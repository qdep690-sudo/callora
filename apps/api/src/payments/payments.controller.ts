import { Body, Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { PaymentsService } from './payments.service';

@ApiTags('Payments & Razorpay')
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @ApiBearerAuth()
  @Post('wallet/recharge')
  createOrder(
    @CurrentUser() user: AuthUser,
    @Body() body: { packageId: string; idempotencyKey?: string },
  ) {
    return this.payments.createRechargeOrder(user.id, body.packageId, body.idempotencyKey);
  }

  @ApiBearerAuth()
  @Post('payments/verify')
  verify(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      providerOrderId: string;
      providerPaymentId: string;
      signature: string;
      method?: string;
    },
  ) {
    return this.payments.verifyPayment(user.id, body);
  }

  @Public()
  @HttpCode(200)
  @Post('payments/webhook')
  webhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-razorpay-signature') signature: string,
    @Body() body: any,
  ) {
    const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body || {});
    return this.payments.handleWebhook(raw, signature || '', body);
  }
}
