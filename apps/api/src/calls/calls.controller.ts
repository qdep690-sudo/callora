import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../common/decorators';
import { CallsService } from './calls.service';

@ApiTags('Video Calls')
@ApiBearerAuth()
@Controller('calls')
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Post('request')
  requestCall(
    @CurrentUser() user: AuthUser,
    @Body() body: { influencerId: string; idempotencyKey?: string },
  ) {
    return this.calls.requestCall(user.id, body.influencerId, body.idempotencyKey);
  }

  @Get('history')
  history(@CurrentUser() user: AuthUser, @Query() query: { page?: string; limit?: string }) {
    return this.calls.getCallHistory(user.id, user.role, query);
  }

  @Get('active')
  active(@CurrentUser() user: AuthUser) {
    return this.calls.getActiveCallForUser(user.id);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.calls.getCallDetail(user.id, user.role, id);
  }

  @Roles(RoleName.INFLUENCER)
  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.calls.acceptCall(user.id, id);
  }

  @Roles(RoleName.INFLUENCER)
  @Post(':id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.calls.rejectCall(user.id, id, body?.reason);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.calls.cancelCall(user.id, id);
  }

  @Post(':id/connected')
  connected(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.calls.markConnected(user.id, id);
  }

  @Post(':id/end')
  end(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.calls.endCall(user.id, id, body?.reason);
  }
}
