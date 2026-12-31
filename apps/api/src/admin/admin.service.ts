import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  InfluencerApprovalStatus,
  NotificationType,
  PaymentStatus,
  PayoutStatus,
  RefundStatus,
  RoleName,
  UserStatus,
  WalletTransactionType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, SettingsService } from '../common/platform.services';
import { NotificationsService } from '../notifications/notifications.service';
import { WalletService } from '../wallet/wallet.service';
import { csvEscape } from '../common/crypto.util';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly walletService: WalletService,
  ) {}

  async getDashboard() {
    const [
      totalUsers,
      totalInfluencers,
      pendingInfluencers,
      onlineInfluencers,
      completedCalls,
      ongoingCalls,
      paymentsAgg,
      coinsConsumedAgg,
      earningsAgg,
      pendingPayoutsAgg,
      openComplaints,
      recentOrders,
      recentCalls,
      topInfluencers,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: { name: RoleName.USER } } }),
      this.prisma.influencer.count(),
      this.prisma.influencer.count({ where: { approvalStatus: InfluencerApprovalStatus.PENDING } }),
      this.prisma.influencer.count({ where: { isOnline: true, approvalStatus: InfluencerApprovalStatus.APPROVED } }),
      this.prisma.videoCall.count({ where: { status: { in: ['COMPLETED', 'ENDED_INSUFFICIENT_BALANCE'] } } }),
      this.prisma.videoCall.count({ where: { status: { in: ['ACCEPTED', 'ACTIVE', 'RINGING'] } } }),
      this.prisma.paymentOrder.aggregate({
        where: { status: PaymentStatus.SUCCESS },
        _sum: { amountInr: true, netCashInr: true, taxInr: true, gatewayFeeInr: true, totalCoins: true },
      }),
      this.prisma.videoCall.aggregate({
        _sum: { totalCoinsCharged: true, platformCoinsEarned: true, influencerCoinsEarned: true },
      }),
      this.prisma.influencerEarning.aggregate({
        _sum: { netAmountInr: true, platformFeeInr: true, grossAmountInr: true },
      }),
      this.prisma.influencerPayout.aggregate({
        where: { status: { in: [PayoutStatus.PENDING, PayoutStatus.APPROVED, PayoutStatus.PROCESSING] } },
        _sum: { netPayoutInr: true, coinsRequested: true },
        _count: { id: true },
      }),
      this.prisma.complaint.count({ where: { status: { in: ['OPEN', 'INVESTIGATING'] } } }),
      this.prisma.paymentOrder.findMany({
        where: { status: PaymentStatus.SUCCESS },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { createdAt: true, amountInr: true, totalCoins: true },
      }),
      this.prisma.videoCall.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { createdAt: true, totalCoinsCharged: true, platformCoinsEarned: true, status: true },
      }),
      this.prisma.influencer.findMany({
        where: { approvalStatus: InfluencerApprovalStatus.APPROVED },
        orderBy: { totalCalls: 'desc' },
        take: 6,
        include: { profile: { select: { stageName: true, avatarUrl: true } } },
      }),
    ]);

    // Build 7-day trend buckets for Recharts analytics
    const days: Array<{ date: string; revenueInr: number; coinsSold: number; calls: number; coinsSpent: number; commissionCoins: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({ date: key, revenueInr: 0, coinsSold: 0, calls: 0, coinsSpent: 0, commissionCoins: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.date, d]));
    for (const o of recentOrders) {
      const key = o.createdAt.toISOString().slice(0, 10);
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.revenueInr += Number(o.amountInr);
        bucket.coinsSold += o.totalCoins;
      }
    }
    for (const c of recentCalls) {
      const key = c.createdAt.toISOString().slice(0, 10);
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.calls += 1;
        bucket.coinsSpent += c.totalCoinsCharged;
        bucket.commissionCoins += c.platformCoinsEarned;
      }
    }

    return {
      kpis: {
        totalUsers,
        totalInfluencers,
        pendingInfluencers,
        onlineInfluencers,
        totalRechargeRevenueInr: Number(paymentsAgg._sum.amountInr ?? 0),
        netCashRevenueInr: Number(paymentsAgg._sum.netCashInr ?? 0),
        totalTaxInr: Number(paymentsAgg._sum.taxInr ?? 0),
        totalGatewayFeesInr: Number(paymentsAgg._sum.gatewayFeeInr ?? 0),
        totalCoinsSold: paymentsAgg._sum.totalCoins ?? 0,
        totalCoinsConsumed: coinsConsumedAgg._sum.totalCoinsCharged ?? 0,
        completedCalls,
        ongoingCalls,
        totalInfluencerEarningsCoins: coinsConsumedAgg._sum.influencerCoinsEarned ?? 0,
        totalInfluencerEarningsInr: Number(earningsAgg._sum.netAmountInr ?? 0),
        totalPlatformCommissionCoins: coinsConsumedAgg._sum.platformCoinsEarned ?? 0,
        totalPlatformCommissionInr: Number(earningsAgg._sum.platformFeeInr ?? 0),
        pendingPayoutsCount: pendingPayoutsAgg._count.id,
        pendingPayoutsInr: Number(pendingPayoutsAgg._sum.netPayoutInr ?? 0),
        openComplaints,
      },
      trends: days,
      topInfluencers: topInfluencers.map((i) => ({
        id: i.id,
        username: i.username,
        stageName: i.profile?.stageName || i.username,
        avatarUrl: i.profile?.avatarUrl,
        coinsPerMinute: i.coinsPerMinute,
        totalCalls: i.totalCalls,
        averageRating: Number(i.averageRating),
        isOnline: i.isOnline,
      })),
    };
  }

  async listUsers(query: { search?: string; status?: string }) {
    const users = await this.prisma.user.findMany({
      where: {
        ...(query.status ? { status: query.status as UserStatus } : {}),
        ...(query.search
          ? {
              OR: [
                { email: { contains: query.search, mode: 'insensitive' } },
                { phone: { contains: query.search } },
                { profile: { fullName: { contains: query.search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        role: true,
        profile: true,
        wallet: true,
        _count: { select: { callsAsUser: true, paymentOrders: true } },
      },
    });
    return users.map(({ passwordHash, ...u }) => ({ ...u, role: u.role.name }));
  }

  async setUserStatus(adminId: string, userId: string, status: UserStatus) {
    const updated = await this.prisma.user.update({ where: { id: userId }, data: { status } });
    await this.audit.log({ actorId: adminId, action: 'USER_STATUS_CHANGED', entityType: 'USER', entityId: userId, details: { status } });
    return { id: updated.id, status: updated.status };
  }

  async listInfluencers(query: { status?: string; search?: string }) {
    const items = await this.prisma.influencer.findMany({
      where: {
        ...(query.status ? { approvalStatus: query.status as InfluencerApprovalStatus } : {}),
        ...(query.search
          ? {
              OR: [
                { username: { contains: query.search, mode: 'insensitive' } },
                { profile: { stageName: { contains: query.search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: [{ approvalStatus: 'asc' }, { createdAt: 'desc' }],
      include: {
        user: { select: { id: true, email: true, phone: true, status: true } },
        profile: true,
        categories: { include: { category: true } },
        commissions: { where: { isActive: true }, take: 1, orderBy: { effectiveFrom: 'desc' } },
        verificationDocs: true,
        pricingHistory: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });
    return items.map((i) => ({
      ...i,
      averageRating: Number(i.averageRating),
      categories: i.categories.map((c) => c.category),
      individualCommissionPct: i.commissions[0] ? Number(i.commissions[0].commissionPct) : null,
    }));
  }

  async approveInfluencer(
    adminId: string,
    influencerId: string,
    body: { status: InfluencerApprovalStatus; isVerified?: boolean; rejectionReason?: string },
  ) {
    const inf = await this.prisma.influencer.findUnique({ where: { id: influencerId } });
    if (!inf) throw new NotFoundException('Influencer not found');

    const updated = await this.prisma.influencer.update({
      where: { id: influencerId },
      data: {
        approvalStatus: body.status,
        ...(body.isVerified !== undefined ? { isVerified: body.isVerified } : body.status === 'APPROVED' ? { isVerified: true } : {}),
        rejectionReason: body.rejectionReason || null,
        approvedById: body.status === 'APPROVED' ? adminId : inf.approvedById,
        approvedAt: body.status === 'APPROVED' ? new Date() : inf.approvedAt,
      },
    });

    await this.notifications.send({
      userId: inf.userId,
      type: NotificationType.INFLUENCER_VERIFICATION,
      title: body.status === 'APPROVED' ? 'Creator Account Approved!' : `Application ${body.status}`,
      message:
        body.status === 'APPROVED'
          ? 'Your Callora creator profile is now live and can receive paid video calls.'
          : body.rejectionReason || `Your creator application status changed to ${body.status}.`,
    });

    await this.audit.log({
      actorId: adminId,
      action: 'INFLUENCER_APPROVAL_UPDATED',
      entityType: 'INFLUENCER',
      entityId: influencerId,
      details: body,
    });

    return updated;
  }

  async overrideInfluencerPricing(
    adminId: string,
    influencerId: string,
    body: { coinsPerMinute?: number; pricingLocked?: boolean; isFeatured?: boolean; isTrending?: boolean; isActive?: boolean; reason?: string },
  ) {
    const inf = await this.prisma.influencer.findUnique({ where: { id: influencerId } });
    if (!inf) throw new NotFoundException('Influencer not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.influencer.update({
        where: { id: influencerId },
        data: {
          ...(body.coinsPerMinute !== undefined ? { coinsPerMinute: body.coinsPerMinute } : {}),
          ...(body.pricingLocked !== undefined ? { pricingLocked: body.pricingLocked } : {}),
          ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
          ...(body.isTrending !== undefined ? { isTrending: body.isTrending } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      });
      if (body.coinsPerMinute !== undefined && body.coinsPerMinute !== inf.coinsPerMinute) {
        await tx.influencerPricingHistory.create({
          data: {
            influencerId,
            previousRate: inf.coinsPerMinute,
            newRate: body.coinsPerMinute,
            minCallMinutes: inf.minCallMinutes,
            maxCallMinutes: inf.maxCallMinutes,
            changedByUserId: adminId,
            isAdminOverride: true,
            reason: body.reason || 'Admin pricing override',
          },
        });
      }
      return res;
    });

    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_INFLUENCER_OVERRIDE',
      entityType: 'INFLUENCER',
      entityId: influencerId,
      details: body,
    });
    return updated;
  }

  async updateCommission(
    adminId: string,
    body: { globalCommissionPct?: number; influencerId?: string; commissionPct?: number; reason?: string },
  ) {
    if (body.globalCommissionPct !== undefined) {
      if (body.globalCommissionPct < 0 || body.globalCommissionPct > 90) {
        throw new BadRequestException('Commission percentage must be between 0 and 90');
      }
      await this.settings.upsert('default_platform_commission_pct', body.globalCommissionPct, 'Default platform commission percentage');
    }

    if (body.influencerId && body.commissionPct !== undefined) {
      if (body.commissionPct < 0 || body.commissionPct > 90) {
        throw new BadRequestException('Commission percentage must be between 0 and 90');
      }
      await this.prisma.$transaction([
        this.prisma.influencerCommission.updateMany({
          where: { influencerId: body.influencerId, isActive: true },
          data: { isActive: false, effectiveTo: new Date() },
        }),
        this.prisma.influencerCommission.create({
          data: {
            influencerId: body.influencerId,
            commissionPct: body.commissionPct,
            reason: body.reason || 'Individual commission override',
            isActive: true,
          },
        }),
      ]);
    }

    await this.audit.log({ actorId: adminId, action: 'COMMISSION_UPDATED', entityType: 'SETTING', details: body });
    return { ok: true, ...body };
  }

  async listTransactions() {
    const [walletTx, orders, refunds] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { wallet: { include: { user: { select: { email: true, profile: { select: { fullName: true } } } } } } },
      }),
      this.prisma.paymentOrder.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          package: { select: { name: true } },
          user: { select: { email: true, profile: { select: { fullName: true } } } },
          transactions: true,
        },
      }),
      this.prisma.refund.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { paymentOrder: true, user: { select: { email: true } } },
      }),
    ]);

    return {
      walletTransactions: walletTx,
      paymentOrders: orders.map((o) => ({
        ...o,
        amountInr: Number(o.amountInr),
        taxInr: Number(o.taxInr),
        gatewayFeeInr: Number(o.gatewayFeeInr),
        netCashInr: Number(o.netCashInr),
      })),
      refunds: refunds.map((r) => ({ ...r, amountInr: Number(r.amountInr) })),
    };
  }

  async processRefund(adminId: string, body: { paymentOrderId: string; coinsToAdjust?: number; reason: string; creditRefundCoins?: boolean }) {
    const order = await this.prisma.paymentOrder.findUnique({ where: { id: body.paymentOrderId } });
    if (!order) throw new NotFoundException('Payment order not found');

    const refund = await this.prisma.$transaction(async (tx) => {
      const created = await tx.refund.create({
        data: {
          paymentOrderId: order.id,
          userId: order.userId,
          amountInr: order.amountInr,
          coinsReversed: body.coinsToAdjust ?? order.totalCoins,
          reason: body.reason,
          status: RefundStatus.COMPLETED,
          processedAt: new Date(),
        },
      });
      if (body.creditRefundCoins && body.coinsToAdjust && body.coinsToAdjust > 0) {
        await this.walletService.creditCoinsAtomic(tx, {
          userId: order.userId,
          amountCoins: body.coinsToAdjust,
          type: WalletTransactionType.REFUND,
          idempotencyKey: `refund-${created.id}`,
          referenceType: 'REFUND',
          referenceId: created.id,
          description: `Refund: ${body.reason}`,
        });
      }
      await tx.paymentOrder.update({ where: { id: order.id }, data: { status: PaymentStatus.REFUNDED } });
      return created;
    });

    await this.notifications.send({
      userId: order.userId,
      type: NotificationType.REFUND_STATUS,
      title: 'Refund Processed',
      message: `Your refund for order ${order.receiptNumber} has been processed.`,
    });

    await this.audit.log({ actorId: adminId, action: 'REFUND_PROCESSED', entityType: 'REFUND', entityId: refund.id, details: body });
    return refund;
  }

  async listPayouts() {
    const items = await this.prisma.influencerPayout.findMany({
      orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }],
      include: {
        influencer: { include: { profile: { select: { stageName: true, avatarUrl: true } }, user: { select: { email: true } } } },
        bankAccount: { select: { accountHolderName: true, bankName: true, accountNumberLast4: true, ifscCode: true, upiId: true } },
      },
    });
    return items.map((p) => ({
      ...p,
      amountInr: Number(p.amountInr),
      tdsInr: Number(p.tdsInr),
      netPayoutInr: Number(p.netPayoutInr),
    }));
  }

  async approvePayout(
    adminId: string,
    payoutId: string,
    body: { status: PayoutStatus; referenceNumber?: string; adminNotes?: string },
  ) {
    const payout = await this.prisma.influencerPayout.findUnique({ where: { id: payoutId }, include: { influencer: true } });
    if (!payout) throw new NotFoundException('Payout request not found');

    const updated = await this.prisma.influencerPayout.update({
      where: { id: payoutId },
      data: {
        status: body.status,
        referenceNumber: body.referenceNumber || payout.referenceNumber,
        adminNotes: body.adminNotes || payout.adminNotes,
        processedById: adminId,
        processedAt: [PayoutStatus.PAID, PayoutStatus.REJECTED].includes(body.status as any) ? new Date() : payout.processedAt,
      },
    });

    if (body.status === PayoutStatus.PAID) {
      await this.prisma.influencerEarning.updateMany({
        where: { influencerId: payout.influencerId, isSettled: false },
        data: { isSettled: true, settledAt: new Date() },
      });
    }

    await this.notifications.send({
      userId: payout.influencer.userId,
      type: NotificationType.PAYOUT_UPDATE,
      title: `Payout ${body.status}`,
      message: `Your payout request of ${payout.coinsRequested} coins (₹${Number(payout.netPayoutInr)}) is now ${body.status}.`,
      data: { payoutId },
    });

    await this.audit.log({ actorId: adminId, action: 'PAYOUT_UPDATED', entityType: 'PAYOUT', entityId: payoutId, details: body });
    return updated;
  }

  async listCalls() {
    return this.prisma.videoCall.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { email: true, profile: { select: { fullName: true } } } },
        influencer: { select: { username: true, profile: { select: { stageName: true } } } },
      },
    });
  }

  async listComplaints() {
    return this.prisma.complaint.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        reporter: { select: { email: true, profile: { select: { fullName: true } } } },
        call: { select: { id: true, roomName: true, totalCoinsCharged: true } },
      },
    });
  }

  async listPackages() {
    return this.walletService.listPackages(true);
  }

  async createOrUpdatePackage(
    adminId: string,
    id: string | null,
    body: {
      name: string;
      description?: string;
      priceInr: number;
      baseCoins: number;
      bonusCoins?: number;
      promoTag?: string;
      promoDiscount?: number;
      isActive?: boolean;
      isPopular?: boolean;
      sortOrder?: number;
    },
  ) {
    const data = {
      name: body.name,
      description: body.description,
      priceInr: body.priceInr,
      baseCoins: body.baseCoins,
      bonusCoins: body.bonusCoins ?? 0,
      promoTag: body.promoTag ?? null,
      promoDiscount: body.promoDiscount ?? 0,
      isActive: body.isActive ?? true,
      isPopular: body.isPopular ?? false,
      sortOrder: body.sortOrder ?? 10,
    };
    const pkg = id
      ? await this.prisma.rechargePackage.update({ where: { id }, data })
      : await this.prisma.rechargePackage.create({ data });

    await this.audit.log({
      actorId: adminId,
      action: id ? 'RECHARGE_PACKAGE_UPDATED' : 'RECHARGE_PACKAGE_CREATED',
      entityType: 'RECHARGE_PACKAGE',
      entityId: pkg.id,
      details: body,
    });
    return pkg;
  }

  async getSettings() {
    return this.settings.getAll();
  }

  async updateSettings(adminId: string, updates: Record<string, any>) {
    for (const [key, value] of Object.entries(updates)) {
      await this.settings.upsert(key, value);
    }
    await this.audit.log({ actorId: adminId, action: 'SETTINGS_UPDATED', entityType: 'ADMIN_SETTING', details: updates });
    return this.settings.getAll();
  }

  async getAuditLogs() {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { email: true, profile: { select: { fullName: true } } } } },
    });
  }

  async exportTransactionsCsv() {
    const orders = await this.prisma.paymentOrder.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { email: true } }, package: { select: { name: true } } },
    });
    const header = 'Receipt,OrderId,UserEmail,Package,AmountINR,TaxINR,GatewayFeeINR,NetCashINR,BaseCoins,BonusCoins,Status,Date';
    const rows = orders.map((o) =>
      [
        o.receiptNumber,
        o.providerOrderId,
        o.user.email || '',
        o.package.name,
        o.amountInr,
        o.taxInr,
        o.gatewayFeeInr,
        o.netCashInr,
        o.baseCoins,
        o.bonusCoins,
        o.status,
        o.createdAt.toISOString(),
      ]
        .map(csvEscape)
        .join(','),
    );
    return [header, ...rows].join('\n');
  }
}
