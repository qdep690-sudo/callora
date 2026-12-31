import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { EarningsService } from './earnings.service';

@ApiTags('Influencer Earnings & Payouts')
@ApiBearerAuth()
@Roles(RoleName.INFLUENCER)
@Controller('influencer')
export class EarningsController {
  constructor(private readonly service: EarningsService) {}

  @Get('earnings')
  earnings(@CurrentUser() user: AuthUser) {
    return this.service.getEarnings(user.id);
  }

  @Get('bank-accounts')
  bankAccounts(@CurrentUser() user: AuthUser) {
    return this.service.listBankAccounts(user.id);
  }

  @Post('bank-accounts')
  addBankAccount(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      accountHolderName: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      upiId?: string;
      panNumber?: string;
      isPrimary?: boolean;
    },
  ) {
    return this.service.addBankAccount(user.id, body);
  }

  @Get('payouts')
  payouts(@CurrentUser() user: AuthUser) {
    return this.service.listPayouts(user.id);
  }

  @Post('payouts/request')
  requestPayout(
    @CurrentUser() user: AuthUser,
    @Body() body: { bankAccountId: string; coinsRequested: number },
  ) {
    return this.service.requestPayout(user.id, body);
  }
}
