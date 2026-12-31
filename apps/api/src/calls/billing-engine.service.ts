import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CallStatus, NotificationType, WalletTransactionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';
import { EventsGateway } from '../notifications/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class BillingEngineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingEngineService.name);
  private intervalHandle: NodeJS.Timeout | null = null;
  private isSweeping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
    private readonly gateway: EventsGateway,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    // Server-authoritative sweep every 5 seconds for active calls
    this.intervalHandle = setInterval(() => {
      this.sweepActiveCalls().catch((err) => this.logger.error('Billing sweep error', err));
    }, 5000);
  }

  onModuleDestroy() {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  computeIntervalCharge(agreedCoinsPerMinute: number, intervalSeconds: number): number {
    const raw = (agreedCoinsPerMinute * intervalSeconds) / 60;
    return Math.max(1, Math.ceil(raw));
  }

  computeSplit(coinsCharged: number, platformCommissionPct: number) {
    const platformCoins = Math.round((coinsCharged * platformCommissionPct) / 100);
    const influencerCoins = Math.max(0, coinsCharged - platformCoins);
    return { platformCoins, influencerCoins };
  }

  async sweepActiveCalls() {
    if (this.isSweeping) return;
    this.isSweeping = true;
    try {
      const activeCalls = await this.prisma.videoCall.findMany({
        where: { status: CallStatus.ACTIVE, connectedAt: { not: null } },
        select: { id: true, connectedAt: true, lastBilledAt: true, billingIntervalSeconds: true },
      });

      const now = Date.now();
      for (const call of activeCalls) {
        const last = (call.lastBilledAt || call.connectedAt)!.getTime();
        const intervalMs = call.billingIntervalSeconds * 1000;
        if (now - last >= intervalMs) {
          await this.billNextInterval(call.id, new Date(now));
        }
      }
    } finally {
      this.isSweeping = false;
    }
  }

  /**
   * Charges the next single billing interval atomically and idempotently.
   * Safe under concurrent invocations because of PostgreSQL row-level locks + unique interval constraint.
   */
  async billNextInterval(callId: string, now: Date = new Date()): Promise<{
    billed: boolean;
    endedInsufficientBalance: boolean;
    balanceAfter: number;
    intervalNumber?: number;
    coinsCharged?: number;
    lowBalance?: boolean;
  }> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          user_id: string;
          influencer_id: string;
          status: string;
          agreed_coins_per_minute: number;
          billing_interval_seconds: number;
          platform_commission_pct: any;
          coin_accounting_value_inr: any;
          total_intervals_billed: number;
          connected_at: Date | null;
          last_billed_at: Date | null;
          total_coins_charged: number;
          influencer_coins_earned: number;
          platform_coins_earned: number;
        }>
      >`SELECT id, user_id, influencer_id, status, agreed_coins_per_minute, billing_interval_seconds,
               platform_commission_pct, coin_accounting_value_inr, total_intervals_billed, connected_at,
               last_billed_at, total_coins_charged, influencer_coins_earned, platform_coins_earned
        FROM video_calls WHERE id = ${callId} FOR UPDATE`;

      const call = rows[0];
      if (!call || call.status !== CallStatus.ACTIVE) {
        return {
          billed: false,
          endedInsufficientBalance: false,
          balanceAfter: 0,
          userId: call?.user_id,
          influencerId: call?.influencer_id,
        };
      }

      const intervalNumber = call.total_intervals_billed + 1;
      const fullIntervalCoins = this.computeIntervalCharge(call.agreed_coins_per_minute, call.billing_interval_seconds);
      const commissionPct = Number(call.platform_commission_pct);

      // Idempotency guard against duplicate interval billing
      const existingBill = await tx.callBillingTransaction.findUnique({
        where: { callId_intervalNumber: { callId: call.id, intervalNumber } },
      });
      if (existingBill) {
        const wallet = await tx.wallet.findUnique({ where: { userId: call.user_id } });
        return {
          billed: false,
          endedInsufficientBalance: false,
          balanceAfter: wallet?.balanceCoins ?? 0,
          userId: call.user_id,
          influencerId: call.influencer_id,
        };
      }

      // Check current wallet balance (locked) so fans can speak until their exact last coin exhausts
      const lockedWallets = await tx.$queryRaw<Array<{ balance_coins: number }>>`
        SELECT balance_coins FROM wallets WHERE user_id = ${call.user_id} FOR UPDATE
      `;
      const availableCoins = lockedWallets[0]?.balance_coins ?? 0;

      // Partial final interval if fan has > 0 coins but less than a full minute remaining
      const coinsToCharge = availableCoins > 0 ? Math.min(fullIntervalCoins, availableCoins) : fullIntervalCoins;
      const billedIntervalSeconds =
        coinsToCharge < fullIntervalCoins
          ? Math.max(1, Math.round((coinsToCharge / fullIntervalCoins) * call.billing_interval_seconds))
          : call.billing_interval_seconds;

      // Cumulative rounding eliminates per-interval rounding drift (e.g., 4 × 25 @ 30% = exactly 30/70)
      const cumulativeCharged = call.total_coins_charged + coinsToCharge;
      const cumulativePlatformCoins = Math.round((cumulativeCharged * commissionPct) / 100);
      const platformCoins = Math.max(0, cumulativePlatformCoins - call.platform_coins_earned);
      const influencerCoins = Math.max(0, coinsToCharge - platformCoins);

      const debit = await this.walletService.debitCoinsAtomic(tx, {
        userId: call.user_id,
        amountCoins: coinsToCharge,
        type: WalletTransactionType.CALL_DEBIT,
        idempotencyKey: `call-bill-${call.id}-int-${intervalNumber}`,
        referenceType: 'VIDEO_CALL',
        referenceId: call.id,
        description:
          coinsToCharge < fullIntervalCoins
            ? `Video call final charge (remaining ${coinsToCharge} coins ≈ ${billedIntervalSeconds}s @ ${call.agreed_coins_per_minute} coins/min)`
            : `Video call charge (interval #${intervalNumber} @ ${call.agreed_coins_per_minute} coins/min)`,
        metadata: { intervalNumber, agreedCoinsPerMinute: call.agreed_coins_per_minute, billedIntervalSeconds },
      });

      if (debit.insufficientBalance) {
        await tx.videoCall.update({
          where: { id: call.id },
          data: {
            status: CallStatus.ENDED_INSUFFICIENT_BALANCE,
            endedAt: now,
            endReason: 'INSUFFICIENT_BALANCE',
            billableSeconds: call.connected_at ? Math.max(0, Math.floor((now.getTime() - call.connected_at.getTime()) / 1000)) : 0,
          },
        });
        await tx.influencer.update({
          where: { id: call.influencer_id },
          data: { inCall: false },
        });
        await tx.callSession.updateMany({
          where: { callId: call.id, endedAt: null },
          data: { endedAt: now, disconnectCause: 'INSUFFICIENT_BALANCE' },
        });

        await this.recordEarningInTx(tx, {
          callId: call.id,
          influencerId: call.influencer_id,
          grossCoins: call.total_coins_charged,
          platformPct: commissionPct,
          platformCoins: call.platform_coins_earned,
          netCoins: call.influencer_coins_earned,
          coinValueInr: Number(call.coin_accounting_value_inr),
        });

        return {
          billed: false,
          endedInsufficientBalance: true,
          balanceAfter: debit.balanceAfter,
          userId: call.user_id,
          influencerId: call.influencer_id,
        };
      }

      const periodStart = call.last_billed_at || call.connected_at || now;
      const periodEnd = new Date(periodStart.getTime() + billedIntervalSeconds * 1000);

      await tx.callBillingTransaction.create({
        data: {
          callId: call.id,
          intervalNumber,
          periodStart,
          periodEnd,
          coinsCharged: coinsToCharge,
          influencerCoins,
          platformCoins,
          idempotencyKey: `cbt-${call.id}-${intervalNumber}`,
        },
      });

      await tx.videoCall.update({
        where: { id: call.id },
        data: {
          lastBilledAt: periodEnd,
          totalIntervalsBilled: intervalNumber,
          billableSeconds: { increment: billedIntervalSeconds },
          totalCoinsCharged: { increment: coinsToCharge },
          influencerCoinsEarned: { increment: influencerCoins },
          platformCoinsEarned: { increment: platformCoins },
        },
      });

      const lowBalance = debit.balanceAfter < fullIntervalCoins * 2;
      return {
        billed: true,
        endedInsufficientBalance: false,
        balanceAfter: debit.balanceAfter,
        intervalNumber,
        coinsCharged: coinsToCharge,
        lowBalance,
        userId: call.user_id,
        influencerId: call.influencer_id,
      };
    });

    if (outcome.billed) {
      this.gateway.emitToCall(callId, 'call:billing_tick', {
        callId,
        intervalNumber: outcome.intervalNumber,
        coinsCharged: outcome.coinsCharged,
        remainingBalance: outcome.balanceAfter,
        lowBalance: outcome.lowBalance,
      });

      if (outcome.lowBalance && outcome.userId) {
        this.gateway.emitToUser(outcome.userId, 'call:low_balance', {
          callId,
          remainingBalance: outcome.balanceAfter,
        });
        await this.notifications.send({
          userId: outcome.userId,
          type: NotificationType.CALL_LOW_BALANCE,
          title: 'Low Coin Balance',
          message: `Only ${outcome.balanceAfter} coins left. Recharge soon to avoid call disconnection.`,
          data: { callId, remainingBalance: outcome.balanceAfter },
        });
      }
    }

    if (outcome.endedInsufficientBalance) {
      this.gateway.emitToCall(callId, 'call:ended', {
        callId,
        status: CallStatus.ENDED_INSUFFICIENT_BALANCE,
        reason: 'INSUFFICIENT_BALANCE',
      });
      if (outcome.influencerId) {
        const inf = await this.prisma.influencer.findUnique({ where: { id: outcome.influencerId } });
        if (inf) this.gateway.emitPresenceUpdate(inf.id, inf.isOnline, inf.isAvailable, false);
      }
    }

    return outcome;
  }

  async recordEarningInTx(
    tx: any,
    params: {
      callId: string;
      influencerId: string;
      grossCoins: number;
      platformPct: number;
      platformCoins: number;
      netCoins: number;
      coinValueInr: number;
    },
  ) {
    if (params.grossCoins <= 0) return null;
    const grossAmountInr = Number((params.grossCoins * params.coinValueInr).toFixed(2));
    const platformFeeInr = Number((params.platformCoins * params.coinValueInr).toFixed(2));
    const netAmountInr = Number((grossAmountInr - platformFeeInr).toFixed(2));

    return tx.influencerEarning.upsert({
      where: { callId: params.callId },
      update: {
        grossCoins: params.grossCoins,
        platformCoins: params.platformCoins,
        netCoins: params.netCoins,
        grossAmountInr,
        platformFeeInr,
        netAmountInr,
      },
      create: {
        callId: params.callId,
        influencerId: params.influencerId,
        grossCoins: params.grossCoins,
        platformPct: params.platformPct,
        platformCoins: params.platformCoins,
        netCoins: params.netCoins,
        coinValueInr: params.coinValueInr,
        grossAmountInr,
        platformFeeInr,
        netAmountInr,
        isSettled: false,
      },
    });
  }
}
