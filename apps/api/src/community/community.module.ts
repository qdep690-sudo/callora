import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CallStatus, ComplaintStatus, NotificationType, RoleName } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { NotificationsService } from '../notifications/notifications.service';

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('influencer/:influencerId')
  async listByInfluencer(@Param('influencerId') influencerId: string) {
    return this.prisma.review.findMany({
      where: { influencerId, isVisible: true },
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { profile: { select: { fullName: true, avatarUrl: true } } } } },
    });
  }

  @ApiBearerAuth()
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: { callId: string; rating: number; comment?: string },
  ) {
    if (!body.rating || body.rating < 1 || body.rating > 5) {
      throw new BadRequestException('Rating must be between 1 and 5');
    }

    const call = await this.prisma.videoCall.findUnique({ where: { id: body.callId } });
    if (!call) throw new NotFoundException('Call not found');
    if (call.userId !== user.id) throw new ForbiddenException('Only the caller can review this call');
    if (call.status !== CallStatus.COMPLETED && call.status !== CallStatus.ENDED_INSUFFICIENT_BALANCE) {
      throw new BadRequestException('Only completed calls can be reviewed');
    }

    const existing = await this.prisma.review.findUnique({ where: { callId: body.callId } });
    if (existing) throw new ConflictException('You have already reviewed this call');

    return this.prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          callId: call.id,
          userId: user.id,
          influencerId: call.influencerId,
          rating: Math.round(body.rating),
          comment: body.comment?.trim() || null,
        },
      });
      const agg = await tx.review.aggregate({
        where: { influencerId: call.influencerId, isVisible: true },
        _avg: { rating: true },
        _count: { id: true },
      });
      await tx.influencer.update({
        where: { id: call.influencerId },
        data: {
          averageRating: Number((agg._avg.rating ?? 0).toFixed(2)),
          totalReviews: agg._count.id,
        },
      });
      return review;
    });
  }

  @ApiBearerAuth()
  @Patch(':id/report')
  async report(@Param('id') id: string) {
    return this.prisma.review.update({ where: { id }, data: { isReported: true } });
  }
}

@ApiTags('Referrals')
@ApiBearerAuth()
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  async myReferrals(@CurrentUser() user: AuthUser) {
    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { referralCode: true },
    });
    const referrals = await this.prisma.referral.findMany({
      where: { referrerId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        referee: { select: { profile: { select: { fullName: true } }, createdAt: true } },
      },
    });
    const totalBonusEarned = referrals
      .filter((r) => r.status === 'REWARDED')
      .reduce((acc, r) => acc + r.bonusCoins, 0);

    return {
      referralCode: me?.referralCode || '',
      totalReferred: referrals.length,
      totalBonusEarned,
      referrals,
    };
  }
}

@ApiTags('Complaints & Disputes')
@ApiBearerAuth()
@Controller('complaints')
export class ComplaintsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: { subject: string; description: string; callId?: string; targetUserId?: string },
  ) {
    if (!body.subject?.trim() || !body.description?.trim()) {
      throw new BadRequestException('Subject and description are required');
    }
    const complaint = await this.prisma.complaint.create({
      data: {
        reporterId: user.id,
        targetUserId: body.targetUserId || null,
        callId: body.callId || null,
        subject: body.subject.trim(),
        description: body.description.trim(),
      },
    });
    await this.notifications.notifyAdmins({
      type: NotificationType.COMPLAINT_FILED,
      title: 'New Complaint Filed',
      message: body.subject.trim(),
      data: { complaintId: complaint.id },
    });
    return complaint;
  }

  @Get('mine')
  listMine(@CurrentUser() user: AuthUser) {
    return this.prisma.complaint.findMany({
      where: { reporterId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Roles(RoleName.ADMIN)
  @Patch(':id')
  resolve(@Param('id') id: string, @Body() body: { status: ComplaintStatus; resolutionNote?: string }) {
    return this.prisma.complaint.update({
      where: { id },
      data: {
        status: body.status,
        resolutionNote: body.resolutionNote,
        resolvedAt: body.status === ComplaintStatus.RESOLVED || body.status === ComplaintStatus.DISMISSED ? new Date() : null,
      },
    });
  }
}

@Module({
  controllers: [ReviewsController, ReferralsController, ComplaintsController],
})
export class CommunityModule {}
