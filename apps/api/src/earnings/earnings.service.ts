import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, PayoutStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { encryptSensitive } from '../common/crypto.util';
import { AuditService, SettingsService } from '../common/platform.services';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class EarningsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private async getInfluencer(userId: string) {
    const inf = await this.prisma.influencer.findUnique({ where: { userId } });
    if (!inf) throw new NotFoundException('Influencer profile not found');
    return inf;
  }

  async getEarnings(userId: string) {
    const inf = await this.getInfluencer(userId);
    const [items, totalAgg, settledAgg, paidPayoutAgg, reservedPayoutAgg, coinValue, minPayout, tdsPct] = await Promise.all([
      this.prisma.influencerEarning.findMany({
        where: { influencerId: inf.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          call: {
            select: {
              id: true,
              billableSeconds: true,
              agreedCoinsPerMinute: true,
              connectedAt: true,
              user: { select: { profile: { select: { fullName: true } } } },
            },
          },
        },
      }),
      this.prisma.influencerEarning.aggregate({
        where: { influencerId: inf.id },
        _sum: { grossCoins: true, platformCoins: true, netCoins: true, grossAmountInr: true, platformFeeInr: true, netAmountInr: true },
      }),
      this.prisma.influencerEarning.aggregate({
        where: { influencerId: inf.id, isSettled: true },
        _sum: { netCoins: true, netAmountInr: true },
      }),
      this.prisma.influencerPayout.aggregate({
        where: { influencerId: inf.id, status: PayoutStatus.PAID },
        _sum: { coinsRequested: true, netPayoutInr: true },
      }),
      this.prisma.influencerPayout.aggregate({
        where: { influencerId: inf.id, status: { in: [PayoutStatus.PENDING, PayoutStatus.APPROVED, PayoutStatus.PROCESSING] } },
        _sum: { coinsRequested: true },
      }),
      this.settings.getNumber('coin_accounting_value_inr', 0.8),
      this.settings.getNumber('min_payout_coins', 200),
      this.settings.getNumber('tds_percentage', 10),
    ]);

    const totalNetCoins = totalAgg._sum.netCoins ?? 0;
    const paidCoins = paidPayoutAgg._sum.coinsRequested ?? 0;
    const reservedCoins = reservedPayoutAgg._sum.coinsRequested ?? 0;
    const availableForPayoutCoins = Math.max(0, totalNetCoins - paidCoins - reservedCoins);

    return {
      summary: {
        grossCoins: totalAgg._sum.grossCoins ?? 0,
        platformCommissionCoins: totalAgg._sum.platformCoins ?? 0,
        netCoinsEarned: totalNetCoins,
        grossAmountInr: Number(totalAgg._sum.grossAmountInr ?? 0),
        platformFeeInr: Number(totalAgg._sum.platformFeeInr ?? 0),
        netAmountInr: Number(totalAgg._sum.netAmountInr ?? 0),
        settledCoins: settledAgg._sum.netCoins ?? 0,
        pendingCoins: Math.max(0, totalNetCoins - paidCoins),
        reservedInPayoutCoins: reservedCoins,
        availableForPayoutCoins,
        availableForPayoutInr: Number((availableForPayoutCoins * coinValue).toFixed(2)),
        paidOutCoins: paidCoins,
        paidOutInr: Number(paidPayoutAgg._sum.netPayoutInr ?? 0),
        coinAccountingValueInr: coinValue,
        minPayoutCoins: minPayout,
        tdsPercentage: tdsPct,
      },
      entries: items.map((e) => ({
        ...e,
        platformPct: Number(e.platformPct),
        coinValueInr: Number(e.coinValueInr),
        grossAmountInr: Number(e.grossAmountInr),
        platformFeeInr: Number(e.platformFeeInr),
        netAmountInr: Number(e.netAmountInr),
      })),
    };
  }

  async listBankAccounts(userId: string) {
    const inf = await this.getInfluencer(userId);
    return this.prisma.bankAccount.findMany({
      where: { influencerId: inf.id },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        accountHolderName: true,
        bankName: true,
        accountNumberLast4: true,
        ifscCode: true,
        upiId: true,
        panNumberLast4: true,
        kycVerified: true,
        isPrimary: true,
        createdAt: true,
      },
    });
  }

  async addBankAccount(
    userId: string,
    dto: {
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      upiId?: string;
      panNumber?: string;
      isPrimary?: boolean;
    },
  ) {
    const inf = await this.getInfluencer(userId);
    const cleaned = dto.accountNumber.replace(/\s+/g, '');
    if (cleaned.length < 6) throw new BadRequestException('Invalid bank account number');

    if (dto.isPrimary) {
      await this.prisma.bankAccount.updateMany({ where: { influencerId: inf.id }, data: { isPrimary: false } });
    }

    const existingCount = await this.prisma.bankAccount.count({ where: { influencerId: inf.id } });
    const created = await this.prisma.bankAccount.create({
      data: {
        influencerId: inf.id,
        accountHolderName: dto.accountHolderName.trim(),
        bankName: dto.bankName.trim(),
        accountNumberLast4: cleaned.slice(-4),
        accountNumberEnc: encryptSensitive(cleaned),
        ifscCode: dto.ifscCode.trim().toUpperCase(),
        upiId: dto.upiId?.trim() || null,
        panNumberLast4: dto.panNumber ? dto.panNumber.trim().toUpperCase().slice(-4) : null,
        isPrimary: dto.isPrimary ?? existingCount === 0,
      },
      select: {
        id: true,
        accountHolderName: true,
        bankName: true,
        accountNumberLast4: true,
        ifscCode: true,
        upiId: true,
        panNumberLast4: true,
        kycVerified: true,
        isPrimary: true,
        createdAt: true,
      },
    });

    await this.audit.log({
      actorId: userId,
      action: 'BANK_ACCOUNT_ADDED',
      entityType: 'BANK_ACCOUNT',
      entityId: created.id,
      details: { last4: created.accountNumberLast4, bankName: created.bankName },
    });

    return created;
  }

  async listPayouts(userId: string) {
    const inf = await this.getInfluencer(userId);
    const payouts = await this.prisma.influencerPayout.findMany({
      where: { influencerId: inf.id },
      orderBy: { requestedAt: 'desc' },
      include: {
        bankAccount: {
          select: { bankName: true, accountNumberLast4: true, ifscCode: true, upiId: true },
        },
      },
    });
    return payouts.map((p) => ({
      ...p,
      amountInr: Number(p.amountInr),
      tdsInr: Number(p.tdsInr),
      netPayoutInr: Number(p.netPayoutInr),
    }));
  }

  async requestPayout(userId: string, dto: { bankAccountId: string; coinsRequested: number }) {
    const inf = await this.getInfluencer(userId);
    if (!dto.coinsRequested || dto.coinsRequested <= 0) {
      throw new BadRequestException('Payout coin amount must be positive');
    }

    const bank = await this.prisma.bankAccount.findFirst({
      where: { id: dto.bankAccountId, influencerId: inf.id },
    });
    if (!bank) throw new NotFoundException('Bank account not found');

    const [minPayout, coinValue, tdsPct] = await Promise.all([
      this.settings.getNumber('min_payout_coins', 200),
      this.settings.getNumber('coin_accounting_value_inr', 0.8),
      this.settings.getNumber('tds_percentage', 10),
    ]);

    if (dto.coinsRequested < minPayout) {
      throw new BadRequestException(`Minimum payout request is ${minPayout} coins`);
    }

    const [earnedAgg, paidAgg, pendingAgg] = await Promise.all([
      this.prisma.influencerEarning.aggregate({ where: { influencerId: inf.id }, _sum: { netCoins: true } }),
      this.prisma.influencerPayout.aggregate({ where: { influencerId: inf.id, status: PayoutStatus.PAID }, _sum: { coinsRequested: true } }),
      this.prisma.influencerPayout.aggregate({
        where: { influencerId: inf.id, status: { in: [PayoutStatus.PENDING, PayoutStatus.APPROVED, PayoutStatus.PROCESSING] } },
        _sum: { coinsRequested: true },
      }),
    ]);

    const available = (earnedAgg._sum.netCoins ?? 0) - (paidAgg._sum.coinsRequested ?? 0) - (pendingAgg._sum.coinsRequested ?? 0);
    if (dto.coinsRequested > available) {
      throw new BadRequestException(`Insufficient available earnings. Available: ${Math.max(0, available)} coins`);
    }

    const amountInr = Number((dto.coinsRequested * coinValue).toFixed(2));
    const tdsInr = Number(((amountInr * tdsPct) / 100).toFixed(2));
    const netPayoutInr = Number((amountInr - tdsInr).toFixed(2));

    const payout = await this.prisma.influencerPayout.create({
      data: {
        influencerId: inf.id,
        bankAccountId: bank.id,
        coinsRequested: dto.coinsRequested,
        amountInr,
        tdsInr,
        netPayoutInr,
        status: PayoutStatus.PENDING,
      },
      include: {
        bankAccount: { select: { bankName: true, accountNumberLast4: true, ifscCode: true } },
      },
    });

    await this.notifications.notifyAdmins({
      type: NotificationType.PAYOUT_REQUESTED,
      title: 'New Payout Request',
      message: `${inf.username} requested payout of ${dto.coinsRequested} coins (₹${netPayoutInr} net).`,
      data: { payoutId: payout.id, influencerId: inf.id },
    });

    return {
      ...payout,
      amountInr: Number(payout.amountInr),
      tdsInr: Number(payout.tdsInr),
      netPayoutInr: Number(payout.netPayoutInr),
    };
  }
}
