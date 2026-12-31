import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CallStatus, InfluencerApprovalStatus, NotificationType, RoleName } from '@prisma/client';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, SettingsService } from '../common/platform.services';
import { EventsGateway } from '../notifications/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { LiveKitService } from './livekit.service';
import { BillingEngineService } from './billing-engine.service';

@Injectable()
export class CallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly gateway: EventsGateway,
    private readonly notifications: NotificationsService,
    private readonly livekit: LiveKitService,
    private readonly billing: BillingEngineService,
  ) {}

  /**
   * Step 1-4 of Call Initiation:
   * - Verifies influencer is approved, online, available, and not already in a call.
   * - Reads authoritative influencer rate from DB (NEVER trusts frontend price).
   * - Checks user wallet can afford at least the first billing interval / minimum duration.
   * - Locks agreedCoinsPerMinute, commission%, and coin accounting value snapshot onto VideoCall.
   */
  async requestCall(userId: string, influencerId: string, idempotencyKey?: string) {
    if (idempotencyKey) {
      const existing = await this.prisma.videoCall.findUnique({ where: { idempotencyKey } });
      if (existing) return existing;
    }

    const influencer = await this.prisma.influencer.findUnique({
      where: { id: influencerId },
      include: { profile: true, user: { select: { id: true } } },
    });
    if (!influencer) throw new NotFoundException('Influencer not found');
    if (influencer.approvalStatus !== InfluencerApprovalStatus.APPROVED || !influencer.isActive) {
      throw new BadRequestException('This influencer is not approved to receive paid calls yet');
    }
    if (influencer.userId === userId) {
      throw new BadRequestException('You cannot start a video call with yourself');
    }
    if (!influencer.isOnline || !influencer.isAvailable) {
      throw new BadRequestException('Influencer is currently offline or unavailable');
    }
    if (influencer.inCall) {
      throw new ConflictException('Influencer is currently busy on another call');
    }

    // Prevent duplicate active/ringing calls for same user or influencer
    const existingActiveForUser = await this.prisma.videoCall.findFirst({
      where: { userId, status: { in: [CallStatus.REQUESTED, CallStatus.RINGING, CallStatus.ACCEPTED, CallStatus.ACTIVE] } },
    });
    if (existingActiveForUser) {
      throw new ConflictException('You already have an active or pending call');
    }
    const existingActiveForInf = await this.prisma.videoCall.findFirst({
      where: { influencerId: influencer.id, status: { in: [CallStatus.REQUESTED, CallStatus.RINGING, CallStatus.ACCEPTED, CallStatus.ACTIVE] } },
    });
    if (existingActiveForInf) {
      throw new ConflictException('Influencer already has an active or incoming call');
    }

    const [wallet, globalCommission, coinValueInr, intervalSeconds] = await Promise.all([
      this.prisma.wallet.upsert({ where: { userId }, update: {}, create: { userId, balanceCoins: 0 } }),
      this.settings.getNumber('default_platform_commission_pct', 30),
      this.settings.getNumber('coin_accounting_value_inr', 0.8),
      this.settings.getNumber('billing_interval_seconds', 60),
    ]);

    const agreedRate = influencer.coinsPerMinute;
    const minRequiredCoins = this.billing.computeIntervalCharge(agreedRate, intervalSeconds) * influencer.minCallMinutes;

    if (wallet.balanceCoins < minRequiredCoins) {
      throw new BadRequestException(
        `Insufficient coin balance. You need at least ${minRequiredCoins} coins to start a call with ${influencer.profile?.stageName || influencer.username} (${agreedRate} coins/min).`,
      );
    }

    const estimatedMaxMinutes = Math.floor(wallet.balanceCoins / agreedRate);
    const individualCommission = await this.prisma.influencerCommission.findFirst({
      where: { influencerId: influencer.id, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    const commissionPct = individualCommission ? Number(individualCommission.commissionPct) : globalCommission;

    const roomName = `callora-${uuid()}`;
    const call = await this.prisma.videoCall.create({
      data: {
        roomName,
        userId,
        influencerId: influencer.id,
        status: CallStatus.RINGING,
        idempotencyKey: idempotencyKey || undefined,
        agreedCoinsPerMinute: agreedRate,
        billingIntervalSeconds: intervalSeconds,
        platformCommissionPct: commissionPct,
        coinAccountingValueInr: coinValueInr,
        estimatedMaxMinutes,
        participants: {
          create: [
            { userId, role: RoleName.USER },
            { userId: influencer.userId, role: RoleName.INFLUENCER },
          ],
        },
      },
      include: {
        user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
        influencer: { include: { profile: true } },
      },
    });

    // Real-time incoming call notification to influencer
    this.gateway.emitToUser(influencer.userId, 'call:incoming', {
      callId: call.id,
      roomName: call.roomName,
      caller: call.user,
      agreedCoinsPerMinute: call.agreedCoinsPerMinute,
      estimatedMaxMinutes: call.estimatedMaxMinutes,
      requestedAt: call.requestedAt,
    });

    await this.notifications.send({
      userId: influencer.userId,
      type: NotificationType.CALL_INCOMING,
      title: 'Incoming Video Call',
      message: `${call.user.profile?.fullName || 'A user'} is calling you at ${agreedRate} coins/min.`,
      data: { callId: call.id, agreedCoinsPerMinute: agreedRate },
    });

    await this.audit.log({
      actorId: userId,
      action: 'CALL_REQUESTED',
      entityType: 'VIDEO_CALL',
      entityId: call.id,
      details: { influencerId, agreedCoinsPerMinute: agreedRate, estimatedMaxMinutes },
    });

    return call;
  }

  async acceptCall(influencerUserId: string, callId: string) {
    const call = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.videoCall.findUnique({
        where: { id: callId },
        include: {
          influencer: { include: { profile: true } },
          user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
        },
      });
      if (!existing) throw new NotFoundException('Call not found');
      if (existing.influencer.userId !== influencerUserId) {
        throw new ForbiddenException('Only the target influencer can accept this call');
      }
      if (existing.status !== CallStatus.RINGING && existing.status !== CallStatus.REQUESTED) {
        throw new BadRequestException(`Call cannot be accepted in status ${existing.status}`);
      }
      if (existing.influencer.inCall) {
        throw new ConflictException('You are already in another call');
      }

      const updated = await tx.videoCall.update({
        where: { id: callId },
        data: { status: CallStatus.ACCEPTED, acceptedAt: new Date() },
        include: {
          influencer: { include: { profile: true } },
          user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
        },
      });

      await tx.influencer.update({
        where: { id: existing.influencerId },
        data: { inCall: true, totalCalls: { increment: 1 } },
      });

      return updated;
    });

    const infCreds = await this.livekit.createRoomCredentials({
      roomName: call.roomName,
      participantIdentity: `inf-${call.influencerId}`,
      participantName: call.influencer.profile?.stageName || call.influencer.username,
    });

    const userCreds = await this.livekit.createRoomCredentials({
      roomName: call.roomName,
      participantIdentity: `usr-${call.userId}`,
      participantName: call.user.profile?.fullName || 'Caller',
    });

    await this.prisma.callSession.create({
      data: {
        callId: call.id,
        provider: infCreds.provider,
        roomName: call.roomName,
      },
    });

    this.gateway.emitToUser(call.userId, 'call:accepted', {
      callId: call.id,
      roomName: call.roomName,
      credentials: userCreds,
    });
    this.gateway.emitPresenceUpdate(call.influencerId, call.influencer.isOnline, call.influencer.isAvailable, true);

    await this.notifications.send({
      userId: call.userId,
      type: NotificationType.CALL_ACCEPTED,
      title: 'Call Accepted!',
      message: `${call.influencer.profile?.stageName || call.influencer.username} accepted your video call.`,
      data: { callId: call.id },
    });

    return { call, credentials: infCreds };
  }

  async rejectCall(influencerUserId: string, callId: string, reason?: string) {
    const call = await this.prisma.videoCall.findUnique({
      where: { id: callId },
      include: { influencer: { include: { profile: true } } },
    });
    if (!call) throw new NotFoundException('Call not found');
    if (call.influencer.userId !== influencerUserId) {
      throw new ForbiddenException('Only the target influencer can reject this call');
    }
    if (![CallStatus.RINGING, CallStatus.REQUESTED].includes(call.status as any)) {
      throw new BadRequestException(`Cannot reject call in status ${call.status}`);
    }

    const updated = await this.prisma.videoCall.update({
      where: { id: callId },
      data: { status: CallStatus.REJECTED, endedAt: new Date(), endedByUserId: influencerUserId, endReason: reason || 'INFLUENCER_REJECTED' },
    });

    this.gateway.emitToUser(call.userId, 'call:rejected', { callId: call.id, reason: updated.endReason });
    await this.notifications.send({
      userId: call.userId,
      type: NotificationType.CALL_REJECTED,
      title: 'Call Declined',
      message: `${call.influencer.profile?.stageName || call.influencer.username} could not take your call right now. No coins were charged.`,
      data: { callId: call.id },
    });

    return updated;
  }

  async cancelCall(userId: string, callId: string) {
    const call = await this.prisma.videoCall.findUnique({ where: { id: callId }, include: { influencer: true } });
    if (!call) throw new NotFoundException('Call not found');
    if (call.userId !== userId) throw new ForbiddenException('Only the caller can cancel');
    if (![CallStatus.RINGING, CallStatus.REQUESTED].includes(call.status as any)) {
      throw new BadRequestException(`Cannot cancel call in status ${call.status}`);
    }

    const updated = await this.prisma.videoCall.update({
      where: { id: callId },
      data: { status: CallStatus.CANCELLED, endedAt: new Date(), endedByUserId: userId, endReason: 'CALLER_CANCELLED' },
    });

    await this.prisma.influencer.update({
      where: { id: call.influencerId },
      data: { missedCalls: { increment: 1 } },
    });

    this.gateway.emitToUser(call.influencer.userId, 'call:cancelled', { callId: call.id });
    return updated;
  }

  /**
   * Marks the call as CONNECTED and starts the server-side billing clock.
   * Bills interval #1 immediately upon successful connection so prepaid balance is verified atomically.
   */
  async markConnected(userId: string, callId: string) {
    const call = await this.prisma.videoCall.findUnique({
      where: { id: callId },
      include: { influencer: true },
    });
    if (!call) throw new NotFoundException('Call not found');
    if (call.userId !== userId && call.influencer.userId !== userId) {
      throw new ForbiddenException('Not a participant of this call');
    }

    await this.prisma.videoCallParticipant.updateMany({
      where: { callId, userId },
      data: { isConnected: true, joinedAt: new Date() },
    });

    if (call.status === CallStatus.ACTIVE) {
      const wallet = await this.prisma.wallet.findUnique({ where: { userId: call.userId } });
      return { status: CallStatus.ACTIVE, alreadyActive: true, connectedAt: call.connectedAt, balanceCoins: wallet?.balanceCoins ?? 0 };
    }

    if (call.status !== CallStatus.ACCEPTED) {
      throw new BadRequestException(`Cannot connect call in status ${call.status}`);
    }

    const now = new Date();
    await this.prisma.videoCall.update({
      where: { id: callId },
      data: { status: CallStatus.ACTIVE, connectedAt: now, lastBilledAt: now },
    });

    // Bill interval #1 atomically immediately when video connects
    const billingRes = await this.billing.billNextInterval(callId, now);

    this.gateway.emitToCall(callId, 'call:connected', {
      callId,
      connectedAt: now,
      agreedCoinsPerMinute: call.agreedCoinsPerMinute,
      remainingBalance: billingRes.balanceAfter,
    });

    return {
      status: billingRes.endedInsufficientBalance ? CallStatus.ENDED_INSUFFICIENT_BALANCE : CallStatus.ACTIVE,
      connectedAt: now,
      balanceCoins: billingRes.balanceAfter,
      firstIntervalBilled: billingRes.billed,
    };
  }

  async endCall(actorUserId: string, callId: string, reason?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const call = await tx.videoCall.findUnique({
        where: { id: callId },
        include: { influencer: { include: { profile: true } } },
      });
      if (!call) throw new NotFoundException('Call not found');
      if (call.userId !== actorUserId && call.influencer.userId !== actorUserId) {
        throw new ForbiddenException('Not a participant of this call');
      }

      if (
        call.status === CallStatus.COMPLETED ||
        call.status === CallStatus.REJECTED ||
        call.status === CallStatus.CANCELLED ||
        call.status === CallStatus.ENDED_INSUFFICIENT_BALANCE
      ) {
        return { call, alreadyEnded: true };
      }

      const now = new Date();
      const wasConnected = !!call.connectedAt;
      const billableSeconds = wasConnected
        ? Math.max(call.billableSeconds, Math.floor((now.getTime() - call.connectedAt!.getTime()) / 1000))
        : 0;

      const updated = await tx.videoCall.update({
        where: { id: callId },
        data: {
          status: wasConnected ? CallStatus.COMPLETED : CallStatus.CANCELLED,
          endedAt: now,
          endedByUserId: actorUserId,
          endReason: reason || (actorUserId === call.userId ? 'USER_ENDED' : 'INFLUENCER_ENDED'),
          billableSeconds,
        },
        include: { influencer: { include: { profile: true } } },
      });

      await tx.influencer.update({
        where: { id: call.influencerId },
        data: {
          inCall: false,
          ...(wasConnected ? { completedCalls: { increment: 1 }, popularityScore: { increment: 5 } } : {}),
        },
      });

      await tx.callSession.updateMany({
        where: { callId, endedAt: null },
        data: { endedAt: now, disconnectCause: updated.endReason },
      });

      await tx.videoCallParticipant.updateMany({
        where: { callId, leftAt: null },
        data: { isConnected: false, leftAt: now },
      });

      if (wasConnected && call.totalCoinsCharged > 0) {
        await this.billing.recordEarningInTx(tx, {
          callId: call.id,
          influencerId: call.influencerId,
          grossCoins: call.totalCoinsCharged,
          platformPct: Number(call.platformCommissionPct),
          platformCoins: call.platformCoinsEarned,
          netCoins: call.influencerCoinsEarned,
          coinValueInr: Number(call.coinAccountingValueInr),
        });
      }

      return { call: updated, alreadyEnded: false };
    });

    if (!result.alreadyEnded) {
      const { call } = result;
      this.gateway.emitToCall(callId, 'call:ended', {
        callId,
        status: call.status,
        reason: call.endReason,
        billableSeconds: call.billableSeconds,
        totalCoinsCharged: call.totalCoinsCharged,
      });
      this.gateway.emitPresenceUpdate(call.influencerId, call.influencer.isOnline, call.influencer.isAvailable, false);

      if (call.status === CallStatus.COMPLETED) {
        await this.notifications.send({
          userId: call.userId,
          type: NotificationType.CALL_COMPLETED,
          title: 'Call Completed',
          message: `Your call with ${call.influencer.profile?.stageName || call.influencer.username} ended (${call.totalCoinsCharged} coins used). Rate your experience!`,
          data: { callId: call.id },
        });
        if (call.influencerCoinsEarned > 0) {
          await this.notifications.send({
            userId: call.influencer.userId,
            type: NotificationType.EARNING_CREDITED,
            title: 'Earnings Added!',
            message: `You earned ${call.influencerCoinsEarned} net coins from your recent call.`,
            data: { callId: call.id, coins: call.influencerCoinsEarned },
          });
        }
      }
    }

    return result.call;
  }

  async getCallDetail(userId: string, role: RoleName, callId: string) {
    const call = await this.prisma.videoCall.findUnique({
      where: { id: callId },
      include: {
        user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
        influencer: { include: { profile: true } },
        billingTransactions: { orderBy: { intervalNumber: 'asc' } },
        review: true,
        earning: true,
      },
    });
    if (!call) throw new NotFoundException('Call not found');
    if (role !== RoleName.ADMIN && call.userId !== userId && call.influencer.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const wallet = await this.prisma.wallet.findUnique({ where: { userId: call.userId } });
    const isCaller = call.userId === userId;
    const isInfluencer = call.influencer.userId === userId;

    let credentials: any = null;
    if ((isCaller || isInfluencer) && (call.status === CallStatus.ACCEPTED || call.status === CallStatus.ACTIVE)) {
      credentials = await this.livekit.createRoomCredentials({
        roomName: call.roomName,
        participantIdentity: isInfluencer ? `inf-${call.influencerId}` : `usr-${call.userId}`,
        participantName: isInfluencer
          ? call.influencer.profile?.stageName || call.influencer.username
          : call.user.profile?.fullName || 'Caller',
      });
    }

    return {
      ...call,
      platformCommissionPct: Number(call.platformCommissionPct),
      coinAccountingValueInr: Number(call.coinAccountingValueInr),
      callerBalanceCoins: wallet?.balanceCoins ?? 0,
      credentials,
    };
  }

  async getActiveCallForUser(userId: string) {
    const inf = await this.prisma.influencer.findUnique({ where: { userId }, select: { id: true } });
    return this.prisma.videoCall.findFirst({
      where: {
        OR: [{ userId }, ...(inf ? [{ influencerId: inf.id }] : [])],
        status: { in: [CallStatus.REQUESTED, CallStatus.RINGING, CallStatus.ACCEPTED, CallStatus.ACTIVE] },
      },
      include: {
        user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
        influencer: { include: { profile: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getCallHistory(userId: string, role: RoleName, query: { page?: string; limit?: string }) {
    const inf = role === RoleName.INFLUENCER ? await this.prisma.influencer.findUnique({ where: { userId } }) : null;
    const where = inf ? { influencerId: inf.id } : { userId };

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));

    const [items, total] = await Promise.all([
      this.prisma.videoCall.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
          influencer: { include: { profile: true } },
          review: true,
          earning: true,
        },
      }),
      this.prisma.videoCall.count({ where }),
    ]);

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}
