import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { WalletService } from './wallet.service';

@ApiTags('Wallet')
@Controller('wallet')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @ApiBearerAuth()
  @Get()
  summary(@CurrentUser() user: AuthUser) {
    return this.walletService.getWalletSummary(user.id);
  }

  @ApiBearerAuth()
  @Get('transactions')
  transactions(@CurrentUser() user: AuthUser, @Query() query: { type?: string; page?: string; limit?: string }) {
    return this.walletService.getTransactions(user.id, query);
  }

  @Public()
  @Get('packages')
  packages() {
    return this.walletService.listPackages(false);
  }

  @ApiBearerAuth()
  @Get('orders/:id/receipt')
  receipt(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.walletService.getReceipt(user.id, id);
  }
}
