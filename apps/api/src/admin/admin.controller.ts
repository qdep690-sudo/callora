import { Body, Controller, Get, Header, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InfluencerApprovalStatus, PayoutStatus, RoleName, UserStatus } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { AdminService } from './admin.service';

@ApiTags('Admin Dashboard')
@ApiBearerAuth()
@Roles(RoleName.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard')
  dashboard() {
    return this.admin.getDashboard();
  }

  @Get('users')
  users(@Query() query: { search?: string; status?: string }) {
    return this.admin.listUsers(query);
  }

  @Patch('users/:id/status')
  setUserStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { status: UserStatus }) {
    return this.admin.setUserStatus(user.id, id, body.status);
  }

  @Get('influencers')
  influencers(@Query() query: { status?: string; search?: string }) {
    return this.admin.listInfluencers(query);
  }

  @Put('influencers/:id/approve')
  approveInfluencer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: InfluencerApprovalStatus; isVerified?: boolean; rejectionReason?: string },
  ) {
    return this.admin.approveInfluencer(user.id, id, body);
  }

  @Put('influencers/:id/override')
  overrideInfluencer(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.admin.overrideInfluencerPricing(user.id, id, body);
  }

  @Put('commission')
  commission(
    @CurrentUser() user: AuthUser,
    @Body() body: { globalCommissionPct?: number; influencerId?: string; commissionPct?: number; reason?: string },
  ) {
    return this.admin.updateCommission(user.id, body);
  }

  @Get('transactions')
  transactions() {
    return this.admin.listTransactions();
  }

  @Get('transactions/export')
  @Header('Content-Type', 'text/csv')
  @Header('Content-Disposition', 'attachment; filename="callora-transactions.csv"')
  exportCsv() {
    return this.admin.exportTransactionsCsv();
  }

  @Post('refunds')
  refund(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.admin.processRefund(user.id, body);
  }

  @Get('payouts')
  payouts() {
    return this.admin.listPayouts();
  }

  @Put('payouts/:id/approve')
  approvePayout(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: PayoutStatus; referenceNumber?: string; adminNotes?: string },
  ) {
    return this.admin.approvePayout(user.id, id, body);
  }

  @Get('calls')
  calls() {
    return this.admin.listCalls();
  }

  @Get('complaints')
  complaints() {
    return this.admin.listComplaints();
  }

  @Get('packages')
  packages() {
    return this.admin.listPackages();
  }

  @Post('packages')
  createPackage(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.admin.createOrUpdatePackage(user.id, null, body);
  }

  @Put('packages/:id')
  updatePackage(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.admin.createOrUpdatePackage(user.id, id, body);
  }

  @Get('settings')
  settings() {
    return this.admin.getSettings();
  }

  @Put('settings')
  updateSettings(@CurrentUser() user: AuthUser, @Body() body: Record<string, any>) {
    return this.admin.updateSettings(user.id, body);
  }

  @Get('audit-logs')
  auditLogs() {
    return this.admin.getAuditLogs();
  }
}
