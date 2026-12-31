import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import Razorpay = require('razorpay');
import { NotificationType, PaymentStatus, WalletTransactionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService, SettingsService } from '../common/platform.services';
import { generateReceiptNumber } from '../common/crypto.util';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly razorpay: any = null;
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private readonly simulationEnabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: WalletService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {
    this.keyId = process.env.RAZORPAY_KEY_ID || '';
    this.keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    this.webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    this.simulationEnabled =
      process.env.PAYMENTS_SIMULATION_MODE === 'true' ||
      (process.env.NODE_ENV !== 'production' && !this.keyId);

    if (this.keyId && this.keySecret) {
      this.razorpay = new Razorpay({ key_id: this.keyId, key_secret: this.keySecret });
      this.logger.log('Razorpay client initialized in LIVE/TEST mode');
    } else {
      this.logger.warn(
        `Razorpay keys not configured. Simulation mode: ${this.simulationEnabled ? 'ENABLED (dev/test)' : 'DISABLED'}`,
      );
    }
  }

  async createRechargeOrder(userId: string, packageId: string, idempotencyKey?: string) {
    const pkg = await this.prisma.rechargePackage.findUnique({ where: { id: packageId } });
    if (!pkg || !pkg.isActive) {
      throw new NotFoundException('Recharge package not found or inactive');
    }

    const idemKey = idempotencyKey?.trim() || `ord-${userId}-${packageId}-${crypto.randomUUID()}`;
    const existing = await this.prisma.paymentOrder.findUnique({ where: { idempotencyKey: idemKey } });
    if (existing) {
      return {
        orderId: existing.id,
        providerOrderId: existing.providerOrderId,
        amountInr: Number(existing.amountInr),
        amountPaise: Math.round(Number(existing.amountInr) * 100),
        currency: 'INR',
        keyId: this.keyId || 'rzp_test_simulated',
        isSimulated: existing.isSimulated,
        package: { id: pkg.id, name: pkg.name, baseCoins: existing.baseCoins, bonusCoins: existing.bonusCoins, totalCoins: existing.totalCoins },
      };
    }

    const priceInr = Number(pkg.priceInr);
    const discountPct = Number(pkg.promoDiscount || 0);
    const payableInr = Math.max(1, Number((priceInr * (1 - discountPct / 100)).toFixed(2)));
    const amountPaise = Math.round(payableInr * 100);
    // Accounting breakdown: 18% GST inclusive & ~2% Razorpay fee + 18% GST on fee
    const taxInr = Number(((payableInr * 18) / 118).toFixed(2));
    const gatewayFeeInr = Number((payableInr * 0.0236).toFixed(2));
    const netCashInr = Number((payableInr - taxInr - gatewayFeeInr).toFixed(2));
    const receiptNumber = generateReceiptNumber();

    let providerOrderId: string;
    let isSimulated = false;

    if (this.razorpay) {
      const rpOrder = await this.razorpay.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: receiptNumber,
        notes: { userId, packageId: pkg.id, packageName: pkg.name },
      });
      providerOrderId = rpOrder.id;
    } else if (this.simulationEnabled) {
      providerOrderId = `order_sim_${crypto.randomBytes(8).toString('hex')}`;
      isSimulated = true;
    } else {
      throw new BadRequestException('Payment gateway is not configured');
    }

    const order = await this.prisma.paymentOrder.create({
      data: {
        userId,
        packageId: pkg.id,
        provider: 'razorpay',
        providerOrderId,
        receiptNumber,
        idempotencyKey: idemKey,
        amountInr: payableInr,
        taxInr,
        gatewayFeeInr,
        netCashInr,
        baseCoins: pkg.baseCoins,
        bonusCoins: pkg.bonusCoins,
        totalCoins: pkg.baseCoins + pkg.bonusCoins,
        status: PaymentStatus.CREATED,
        isSimulated,
      },
    });

    return {
      orderId: order.id,
      providerOrderId: order.providerOrderId,
      receiptNumber: order.receiptNumber,
      amountInr: payableInr,
      amountPaise,
      currency: 'INR',
      keyId: this.keyId || 'rzp_test_simulated',
      isSimulated,
      package: {
        id: pkg.id,
        name: pkg.name,
        baseCoins: order.baseCoins,
        bonusCoins: order.bonusCoins,
        totalCoins: order.totalCoins,
      },
    };
  }

  verifyRazorpaySignature(providerOrderId: string, providerPaymentId: string, signature: string): boolean {
    if (!this.keySecret) return false;
    const expected = crypto
      .createHmac('sha256', this.keySecret)
      .update(`${providerOrderId}|${providerPaymentId}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature || '', 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!this.webhookSecret) return false;
    const expected = crypto.createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature || '', 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /**
   * Idempotent settlement helper called by BOTH backend verify endpoint and webhook handler.
   */
  async settleSuccessfulPayment(params: {
    providerOrderId: string;
    providerPaymentId: string;
    signature?: string;
    signatureValid: boolean;
    method?: string;
    rawPayload?: any;
  }) {
    const result = await this.prisma.$transaction(async (tx) => {
      const orderRows = await tx.$queryRaw<Array<{ id: string; user_id: string; status: string; total_coins: number; bonus_coins: number; base_coins: number; amount_inr: any; credited_at: Date | null }>>`
        SELECT id, user_id, status, total_coins, bonus_coins, base_coins, amount_inr, credited_at
        FROM payment_orders WHERE provider_order_id = ${params.providerOrderId} FOR UPDATE
      `;
      const order = orderRows[0];
      if (!order) throw new NotFoundException('Payment order not found');

      // Record payment transaction idempotently
      await tx.paymentTransaction.upsert({
        where: { providerPaymentId: params.providerPaymentId },
        update: {
          status: PaymentStatus.SUCCESS,
          signatureValid: params.signatureValid,
          method: params.method || undefined,
        },
        create: {
          orderId: order.id,
          providerPaymentId: params.providerPaymentId,
          signature: params.signature,
          signatureValid: params.signatureValid,
          method: params.method || 'online',
          status: PaymentStatus.SUCCESS,
          amountInr: order.amount_inr,
          rawPayload: params.rawPayload ?? undefined,
        },
      });

      if (order.status === PaymentStatus.SUCCESS && order.credited_at) {
        return { orderId: order.id, userId: order.user_id, duplicate: true, totalCoins: order.total_coins };
      }

      const creditRes = await this.walletService.creditCoinsAtomic(tx, {
        userId: order.user_id,
        amountCoins: order.total_coins,
        bonusCoins: order.bonus_coins,
        type: WalletTransactionType.RECHARGE,
        idempotencyKey: `recharge-credit-${order.id}`,
        referenceType: 'PAYMENT_ORDER',
        referenceId: order.id,
        description: `Coin recharge (${order.base_coins} base + ${order.bonus_coins} bonus coins)`,
      });

      await tx.paymentOrder.update({
        where: { id: order.id },
        data: { status: PaymentStatus.SUCCESS, creditedAt: new Date() },
      });

      // Trigger qualifying referral reward on first successful recharge
      const referral = await tx.referral.findFirst({
        where: { refereeId: order.user_id, status: 'PENDING' },
      });
      let referralRewarded: { referrerId: string; referrerBonus: number; refereeBonus: number } | null = null;
      if (referral) {
        const refBonus = await this.settings.getNumber('referral_bonus_referrer', 50);
        const refereeBonus = await this.settings.getNumber('referral_bonus_referee', 25);

        await this.walletService.creditCoinsAtomic(tx, {
          userId: referral.referrerId,
          amountCoins: refBonus,
          type: WalletTransactionType.REFERRAL_BONUS,
          idempotencyKey: `ref-referrer-${referral.id}`,
          referenceType: 'REFERRAL',
          referenceId: referral.id,
          description: 'Referral bonus for inviting a friend who recharged',
        });
        await this.walletService.creditCoinsAtomic(tx, {
          userId: order.user_id,
          amountCoins: refereeBonus,
          type: WalletTransactionType.REFERRAL_BONUS,
          idempotencyKey: `ref-referee-${referral.id}`,
          referenceType: 'REFERRAL',
          referenceId: referral.id,
          description: 'Welcome bonus from referral code',
        });
        await tx.referral.update({
          where: { id: referral.id },
          data: { status: 'REWARDED', bonusCoins: refBonus, rewardedAt: new Date() },
        });
        referralRewarded = { referrerId: referral.referrerId, referrerBonus: refBonus, refereeBonus };
      }

      return {
        orderId: order.id,
        userId: order.user_id,
        duplicate: false,
        totalCoins: order.total_coins,
        balanceAfter: creditRes.balanceAfter,
        referralRewarded,
      };
    });

    if (!result.duplicate) {
      await this.notifications.send({
        userId: result.userId,
        type: NotificationType.RECHARGE_SUCCESS,
        title: 'Coins Added to Wallet!',
        message: `${result.totalCoins} coins have been credited to your Callora wallet.`,
        data: { orderId: result.orderId, coins: result.totalCoins },
      });

      if (result.referralRewarded) {
        await this.notifications.send({
          userId: result.referralRewarded.referrerId,
          type: NotificationType.RECHARGE_SUCCESS,
          title: 'Referral Bonus Credited!',
          message: `You earned ${result.referralRewarded.referrerBonus} bonus coins from your referral.`,
        });
      }

      await this.audit.log({
        actorId: result.userId,
        action: 'PAYMENT_CREDITED',
        entityType: 'PAYMENT_ORDER',
        entityId: result.orderId,
        details: { providerPaymentId: params.providerPaymentId, coins: result.totalCoins },
      });
    }

    return result;
  }

  async verifyPayment(
    userId: string,
    body: {
      providerOrderId: string;
      providerPaymentId: string;
      signature: string;
      simulate?: boolean;
      method?: string;
    },
  ) {
    const order = await this.prisma.paymentOrder.findUnique({ where: { providerOrderId: body.providerOrderId } });
    if (!order) throw new NotFoundException('Payment order not found');
    if (order.userId !== userId) throw new ForbiddenException('Order does not belong to you');

    let signatureValid = false;
    if (order.isSimulated) {
      if (!this.simulationEnabled) {
        throw new BadRequestException('Simulated payments are disabled in this environment');
      }
      signatureValid = true;
    } else {
      signatureValid = this.verifyRazorpaySignature(body.providerOrderId, body.providerPaymentId, body.signature);
      if (!signatureValid) {
        await this.prisma.paymentOrder.update({ where: { id: order.id }, data: { status: PaymentStatus.FAILED } });
        await this.notifications.send({
          userId,
          type: NotificationType.RECHARGE_FAILED,
          title: 'Payment Verification Failed',
          message: 'We could not verify your payment signature. No coins were credited.',
        });
        throw new BadRequestException('Invalid Razorpay payment signature');
      }
    }

    return this.settleSuccessfulPayment({
      providerOrderId: body.providerOrderId,
      providerPaymentId: body.providerPaymentId || `pay_sim_${crypto.randomBytes(6).toString('hex')}`,
      signature: body.signature,
      signatureValid,
      method: body.method || (order.isSimulated ? 'simulated_upi' : 'razorpay'),
    });
  }

  async handleWebhook(rawBody: string, signature: string, parsedPayload: any) {
    const sigValid = this.webhookSecret
      ? this.verifyWebhookSignature(rawBody, signature)
      : this.simulationEnabled && process.env.NODE_ENV !== 'production';

    if (!sigValid) {
      this.logger.warn('Rejected Razorpay webhook with invalid signature');
      throw new BadRequestException('Invalid webhook signature');
    }

    const eventId =
      parsedPayload?.payload?.payment?.entity?.id && parsedPayload?.event
        ? `${parsedPayload.event}:${parsedPayload.payload.payment.entity.id}`
        : parsedPayload?.event_id || `evt-${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 24)}`;

    // Idempotent duplicate webhook check
    const existing = await this.prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
    if (existing) {
      return { ok: true, duplicate: true, eventId };
    }

    const eventRecord = await this.prisma.paymentWebhookEvent.create({
      data: {
        provider: 'razorpay',
        eventId,
        eventType: parsedPayload?.event || 'unknown',
        signatureValid: sigValid,
        payload: parsedPayload,
      },
    });

    try {
      const event = parsedPayload?.event;
      const entity = parsedPayload?.payload?.payment?.entity;

      if ((event === 'payment.captured' || event === 'order.paid') && entity?.order_id && entity?.id) {
        await this.settleSuccessfulPayment({
          providerOrderId: entity.order_id,
          providerPaymentId: entity.id,
          signature,
          signatureValid: sigValid,
          method: entity.method,
          rawPayload: parsedPayload,
        });
      } else if (event === 'payment.failed' && entity?.order_id) {
        const order = await this.prisma.paymentOrder.findUnique({ where: { providerOrderId: entity.order_id } });
        if (order && order.status !== PaymentStatus.SUCCESS) {
          await this.prisma.paymentOrder.update({ where: { id: order.id }, data: { status: PaymentStatus.FAILED } });
          await this.notifications.send({
            userId: order.userId,
            type: NotificationType.RECHARGE_FAILED,
            title: 'Payment Failed',
            message: entity.error_description || 'Your payment failed. Please try again.',
          });
        }
      }

      await this.prisma.paymentWebhookEvent.update({
        where: { id: eventRecord.id },
        data: { processed: true, processedAt: new Date() },
      });
      return { ok: true, duplicate: false, eventId };
    } catch (err: any) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: eventRecord.id },
        data: { processingError: err?.message || 'Webhook processing error' },
      });
      throw err;
    }
  }
}
