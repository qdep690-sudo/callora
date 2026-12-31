import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma, TransactionDirection, WalletTransactionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureWallet(userId: string) {
    return this.prisma.wallet.upsert({
      where: { userId },
      update: {},
      create: { userId, balanceCoins: 0 },
    });
  }

  async getWalletSummary(userId: string) {
    const wallet = await this.ensureWallet(userId);
    const [recentOrders, recentTx] = await Promise.all([
      this.prisma.paymentOrder.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { package: true },
      }),
      this.prisma.walletTransaction.findMany({
        where: { walletId: wallet.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    return {
      ...wallet,
      recentOrders: recentOrders.map((o) => ({
        ...o,
        amountInr: Number(o.amountInr),
        taxInr: Number(o.taxInr),
        gatewayFeeInr: Number(o.gatewayFeeInr),
        netCashInr: Number(o.netCashInr),
      })),
      recentTransactions: recentTx,
    };
  }

  async getTransactions(userId: string, query: { type?: string; page?: string; limit?: string }) {
    const wallet = await this.ensureWallet(userId);
    const where: Prisma.WalletTransactionWhereInput = { walletId: wallet.id };
    if (query.type && Object.values(WalletTransactionType).includes(query.type as WalletTransactionType)) {
      where.type = query.type as WalletTransactionType;
    }
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));

    const [items, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.walletTransaction.count({ where }),
    ]);

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async listPackages(includeInactive = false) {
    const packages = await this.prisma.rechargePackage.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { priceInr: 'asc' }],
    });
    return packages.map((p) => ({
      ...p,
      priceInr: Number(p.priceInr),
      promoDiscount: Number(p.promoDiscount),
      totalCoins: p.baseCoins + p.bonusCoins,
    }));
  }

  async getReceipt(userId: string, orderId: string) {
    const order = await this.prisma.paymentOrder.findFirst({
      where: { id: orderId, userId },
      include: {
        package: true,
        transactions: true,
        user: { select: { email: true, phone: true, profile: { select: { fullName: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Receipt not found');
    return {
      receiptNumber: order.receiptNumber,
      orderId: order.id,
      providerOrderId: order.providerOrderId,
      packageName: order.package.name,
      customerName: order.user.profile?.fullName || 'Customer',
      customerEmail: order.user.email,
      amountInr: Number(order.amountInr),
      taxInr: Number(order.taxInr),
      baseCoins: order.baseCoins,
      bonusCoins: order.bonusCoins,
      totalCoins: order.totalCoins,
      status: order.status,
      isSimulated: order.isSimulated,
      paymentId: order.transactions[0]?.providerPaymentId ?? null,
      method: order.transactions[0]?.method ?? null,
      creditedAt: order.creditedAt,
      createdAt: order.createdAt,
    };
  }

  /**
   * Atomic, idempotent wallet credit using PostgreSQL row-level locking.
   */
  async creditCoinsAtomic(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      amountCoins: number;
      type: WalletTransactionType;
      idempotencyKey: string;
      description: string;
      referenceType?: string;
      referenceId?: string;
      bonusCoins?: number;
      metadata?: Record<string, any>;
    },
  ) {
    if (params.amountCoins <= 0) {
      throw new BadRequestException('Credit amount must be positive');
    }

    // Check idempotency first
    const existing = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) return { transaction: existing, duplicate: true };

    await tx.wallet.upsert({
      where: { userId: params.userId },
      update: {},
      create: { userId: params.userId, balanceCoins: 0 },
    });

    const lockedRows = await tx.$queryRaw<Array<{ id: string; balance_coins: number }>>`
      SELECT id, balance_coins FROM wallets WHERE user_id = ${params.userId} FOR UPDATE
    `;
    const walletRow = lockedRows[0];
    if (!walletRow) throw new NotFoundException('Wallet not found');

    const before = walletRow.balance_coins;
    const after = before + params.amountCoins;
    const purchasedInc = params.type === WalletTransactionType.RECHARGE ? params.amountCoins - (params.bonusCoins ?? 0) : 0;
    const bonusInc =
      params.type === WalletTransactionType.BONUS || params.type === WalletTransactionType.REFERRAL_BONUS
        ? params.amountCoins
        : params.bonusCoins ?? 0;
    const refundInc = params.type === WalletTransactionType.REFUND ? params.amountCoins : 0;

    await tx.wallet.update({
      where: { id: walletRow.id },
      data: {
        balanceCoins: after,
        totalCoinsPurchased: { increment: Math.max(0, purchasedInc) },
        totalBonusCoins: { increment: Math.max(0, bonusInc) },
        totalCoinsRefunded: { increment: Math.max(0, refundInc) },
        version: { increment: 1 },
      },
    });

    const wtx = await tx.walletTransaction.create({
      data: {
        walletId: walletRow.id,
        type: params.type,
        direction: TransactionDirection.CREDIT,
        amountCoins: params.amountCoins,
        balanceBefore: before,
        balanceAfter: after,
        idempotencyKey: params.idempotencyKey,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        description: params.description,
        metadata: params.metadata ?? undefined,
      },
    });

    return { transaction: wtx, balanceAfter: after, duplicate: false };
  }

  /**
   * Atomic, idempotent wallet debit with row-level lock guaranteeing balance NEVER goes negative.
   */
  async debitCoinsAtomic(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      amountCoins: number;
      type: WalletTransactionType;
      idempotencyKey: string;
      description: string;
      referenceType?: string;
      referenceId?: string;
      metadata?: Record<string, any>;
    },
  ): Promise<{ ok: boolean; insufficientBalance: boolean; duplicate: boolean; balanceAfter: number; transaction?: any }> {
    if (params.amountCoins <= 0) {
      throw new BadRequestException('Debit amount must be positive');
    }

    const existing = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existing) {
      return { ok: true, insufficientBalance: false, duplicate: true, balanceAfter: existing.balanceAfter, transaction: existing };
    }

    const lockedRows = await tx.$queryRaw<Array<{ id: string; balance_coins: number }>>`
      SELECT id, balance_coins FROM wallets WHERE user_id = ${params.userId} FOR UPDATE
    `;
    const walletRow = lockedRows[0];
    if (!walletRow) {
      return { ok: false, insufficientBalance: true, duplicate: false, balanceAfter: 0 };
    }

    const before = walletRow.balance_coins;
    if (before < params.amountCoins) {
      return { ok: false, insufficientBalance: true, duplicate: false, balanceAfter: before };
    }

    const after = before - params.amountCoins;
    await tx.wallet.update({
      where: { id: walletRow.id },
      data: {
        balanceCoins: after,
        totalCoinsSpent: {
          increment: params.type === WalletTransactionType.CALL_DEBIT ? params.amountCoins : 0,
        },
        version: { increment: 1 },
      },
    });

    const wtx = await tx.walletTransaction.create({
      data: {
        walletId: walletRow.id,
        type: params.type,
        direction: TransactionDirection.DEBIT,
        amountCoins: params.amountCoins,
        balanceBefore: before,
        balanceAfter: after,
        idempotencyKey: params.idempotencyKey,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        description: params.description,
        metadata: params.metadata ?? undefined,
      },
    });

    return { ok: true, insufficientBalance: false, duplicate: false, balanceAfter: after, transaction: wtx };
  }
}
