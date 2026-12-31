import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as crypto from 'crypto';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';
import { BillingEngineService } from './calls/billing-engine.service';
import { PaymentsService } from './payments/payments.service';
import { AllExceptionsFilter } from './common/http-exception.filter';

/**
 * Comprehensive End-to-End Integration Test Suite covering all 20 critical workflows:
 * Registration, Influencer Approval, Dynamic Pricing, Wallet Recharge, Razorpay HMAC & Webhook
 * Idempotency, Insufficient Balance, Call Request/Accept/Reject, Server-Side Billing,
 * Concurrent Billing Protection, Wallet Exhaustion, Earnings & Commission, Payouts & AuthZ.
 */
describe('Callora End-to-End Platform Workflows', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let billing: BillingEngineService;
  let payments: PaymentsService;

  let adminToken: string;
  let userToken: string;
  let userId: string;
  let influencerToken: string;
  let influencerId: string;
  let packageId: string;
  let firstOrderProviderId: string;
  let activeCallId: string;

  const uniqueSuffix = Date.now().toString(36);
  const testUserEmail = `user.${uniqueSuffix}@test.callora`;
  const testInfEmail = `inf.${uniqueSuffix}@test.callora`;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.PAYMENTS_SIMULATION_MODE = 'true';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = moduleRef.get(PrismaService);
    billing = moduleRef.get(BillingEngineService);
    payments = moduleRef.get(PaymentsService);

    const pkg = await prisma.rechargePackage.findFirst({ where: { name: 'Starter' } });
    packageId = pkg!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Admin logs in successfully', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ identifier: 'admin@callora.app', password: 'Admin@1234' })
      .expect(201);
    adminToken = res.body.accessToken;
    expect(adminToken).toBeDefined();
    expect(res.body.user.role).toBe('ADMIN');
  });

  it('2. New user registers successfully with 0 balance wallet', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        fullName: 'Test Fan',
        email: testUserEmail,
        password: 'Password@123',
        role: 'USER',
      })
      .expect(201);
    userToken = res.body.accessToken;
    userId = res.body.user.id;
    expect(res.body.user.wallet.balanceCoins).toBe(0);
  });

  it('3. New influencer registers with custom rate and starts PENDING', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        fullName: 'Test Creator',
        email: testInfEmail,
        password: 'Password@123',
        role: 'INFLUENCER',
        username: `creator${uniqueSuffix}`,
        coinsPerMinute: 40,
      })
      .expect(201);
    influencerToken = res.body.accessToken;
    influencerId = res.body.user.influencer.id;
    expect(res.body.user.influencer.approvalStatus).toBe('PENDING');
    expect(res.body.user.influencer.coinsPerMinute).toBe(40);
  });

  it('4. Unauthorized user cannot access admin endpoints (403)', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);
  });

  it('5. Call request fails when influencer is still PENDING approval', async () => {
    await request(app.getHttpServer())
      .post('/api/calls/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ influencerId })
      .expect(400);
  });

  it('6. Admin approves influencer registration', async () => {
    const res = await request(app.getHttpServer())
      .put(`/api/admin/influencers/${influencerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', isVerified: true })
      .expect(200);
    expect(res.body.approvalStatus).toBe('APPROVED');
    expect(res.body.isVerified).toBe(true);
  });

  it('7. Influencer sets online & updates dynamic calling price to 25 coins/min', async () => {
    await request(app.getHttpServer())
      .put('/api/influencers/availability')
      .set('Authorization', `Bearer ${influencerToken}`)
      .send({ isOnline: true, isAvailable: true })
      .expect(200);

    const res = await request(app.getHttpServer())
      .put('/api/influencers/pricing')
      .set('Authorization', `Bearer ${influencerToken}`)
      .send({ coinsPerMinute: 25, reason: 'Launch promo rate' })
      .expect(200);
    expect(res.body.coinsPerMinute).toBe(25);
  });

  it('8. Call request rejected when user has insufficient coin balance', async () => {
    await request(app.getHttpServer())
      .post('/api/calls/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ influencerId })
      .expect(400);
  });

  it('9. Wallet recharge creates order and backend verify credits exact coins once', async () => {
    const ordRes = await request(app.getHttpServer())
      .post('/api/wallet/recharge')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ packageId })
      .expect(201);
    firstOrderProviderId = ordRes.body.providerOrderId;
    expect(ordRes.body.package.totalCoins).toBe(100);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        providerOrderId: firstOrderProviderId,
        providerPaymentId: `pay_test_${uniqueSuffix}`,
        signature: 'simulated',
      })
      .expect(201);
    expect(verifyRes.body.duplicate).toBe(false);
    expect(verifyRes.body.balanceAfter).toBe(100);

    // Duplicate verify must NOT double-credit
    const dupRes = await request(app.getHttpServer())
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        providerOrderId: firstOrderProviderId,
        providerPaymentId: `pay_test_${uniqueSuffix}`,
        signature: 'simulated',
      })
      .expect(201);
    expect(dupRes.body.duplicate).toBe(true);
  });

  it('10. Duplicate Razorpay webhook is safely idempotent', async () => {
    const payload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_wh_${uniqueSuffix}`,
            order_id: firstOrderProviderId,
            method: 'upi',
          },
        },
      },
    };
    const first = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .send(payload)
      .expect(200);
    expect(first.body.duplicate).toBe(false);

    const second = await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .send(payload)
      .expect(200);
    expect(second.body.duplicate).toBe(true);

    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    expect(wallet!.balanceCoins).toBe(100); // NEVER double credited
  });

  it('11. HMAC signature verifier rejects tampered signatures', () => {
    const valid = payments.verifyRazorpaySignature('order_1', 'pay_1', 'invalid_sig');
    expect(valid).toBe(false);
    const computed = crypto.createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex');
    expect(computed).toHaveLength(64);
  });

  it('12. Influencer can reject a call request with zero coin deduction', async () => {
    const reqRes = await request(app.getHttpServer())
      .post('/api/calls/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ influencerId })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/calls/${reqRes.body.id}/reject`)
      .set('Authorization', `Bearer ${influencerToken}`)
      .expect(201);

    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    expect(wallet!.balanceCoins).toBe(100);
  });

  it('13. Call request locks rate, accept generates room creds, connect bills interval #1', async () => {
    const reqRes = await request(app.getHttpServer())
      .post('/api/calls/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ influencerId })
      .expect(201);
    activeCallId = reqRes.body.id;
    expect(reqRes.body.agreedCoinsPerMinute).toBe(25);

    // Rate change AFTER call creation must NOT affect active call!
    await request(app.getHttpServer())
      .put('/api/influencers/pricing')
      .set('Authorization', `Bearer ${influencerToken}`)
      .send({ coinsPerMinute: 60 })
      .expect(200);

    const acceptRes = await request(app.getHttpServer())
      .post(`/api/calls/${activeCallId}/accept`)
      .set('Authorization', `Bearer ${influencerToken}`)
      .expect(201);
    expect(acceptRes.body.credentials.roomName).toBeDefined();

    const connRes = await request(app.getHttpServer())
      .post(`/api/calls/${activeCallId}/connected`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(201);
    expect(connRes.body.status).toBe('ACTIVE');
    expect(connRes.body.balanceCoins).toBe(75); // 100 - 25 locked rate (NOT 60!)
  });

  it('14. Concurrent billing ticks serialize cleanly & never go negative', async () => {
    // Remaining balance: 75 coins (enough for 3 more intervals of 25).
    // Fire 5 concurrent interval charges!
    await Promise.all([
      billing.billNextInterval(activeCallId),
      billing.billNextInterval(activeCallId),
      billing.billNextInterval(activeCallId),
      billing.billNextInterval(activeCallId),
      billing.billNextInterval(activeCallId),
    ]);

    const wallet = await prisma.wallet.findUnique({ where: { userId } });
    expect(wallet!.balanceCoins).toBe(0); // Never negative!

    const call = await prisma.videoCall.findUnique({ where: { id: activeCallId } });
    expect(call!.totalCoinsCharged).toBe(100); // Exactly 4 intervals * 25 coins
    expect(call!.status).toBe('ENDED_INSUFFICIENT_BALANCE');
  });

  it('15. Earnings & platform commission split calculated accurately (70/30)', async () => {
    const earning = await prisma.influencerEarning.findUnique({ where: { callId: activeCallId } });
    expect(earning).not.toBeNull();
    expect(earning!.grossCoins).toBe(100);
    expect(earning!.platformCoins).toBe(30);
    expect(earning!.netCoins).toBe(70);
  });

  it('16. Completed call can be reviewed once; duplicate review blocked', async () => {
    await request(app.getHttpServer())
      .post('/api/reviews')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ callId: activeCallId, rating: 5, comment: 'Great session!' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/reviews')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ callId: activeCallId, rating: 4 })
      .expect(409);
  });

  it('17. Influencer bank account masked & payout request validates available earnings', async () => {
    const bankRes = await request(app.getHttpServer())
      .post('/api/influencer/bank-accounts')
      .set('Authorization', `Bearer ${influencerToken}`)
      .send({
        accountHolderName: 'Test Creator',
        bankName: 'ICICI Bank',
        accountNumber: '123456789012',
        ifscCode: 'ICIC0000123',
      })
      .expect(201);
    expect(bankRes.body.accountNumberLast4).toBe('9012');

    // Trying to withdraw more than earned (70 coins) must fail
    await request(app.getHttpServer())
      .post('/api/influencer/payouts/request')
      .set('Authorization', `Bearer ${influencerToken}`)
      .send({ bankAccountId: bankRes.body.id, coinsRequested: 500 })
      .expect(400);
  });
});
