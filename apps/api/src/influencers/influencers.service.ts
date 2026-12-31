import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InfluencerApprovalStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, SettingsService } from '../common/platform.services';
import { EventsGateway } from '../notifications/events.gateway';
import {
  AddMediaDto,
  CreateCategoryDto,
  UpdateAvailabilityDto,
  UpdateInfluencerProfileDto,
  UpdatePricingDto,
} from './influencers.dto';

@Injectable()
export class InfluencersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly gateway: EventsGateway,
  ) {}

  async listCategories(includeInactive = false) {
    return this.prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: {
          select: {
            influencers: {
              where: {
                influencer: { approvalStatus: InfluencerApprovalStatus.APPROVED, isActive: true },
              },
            },
          },
        },
      },
    });
  }

  async createCategory(dto: CreateCategoryDto) {
    return this.prisma.category.create({
      data: {
        name: dto.name,
        slug: dto.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
        icon: dto.icon || 'Sparkles',
        description: dto.description,
        sortOrder: dto.sortOrder ?? 99,
      },
    });
  }

  async listMarketplace(query: {
    search?: string;
    category?: string;
    language?: string;
    minPrice?: string;
    maxPrice?: string;
    onlineOnly?: string;
    availableOnly?: string;
    minRating?: string;
    featured?: string;
    trending?: string;
    sort?: string;
    page?: string;
    limit?: string;
  }) {
    const where: Prisma.InfluencerWhereInput = {
      approvalStatus: InfluencerApprovalStatus.APPROVED,
      isActive: true,
    };

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { username: { contains: q, mode: 'insensitive' } },
        { profile: { stageName: { contains: q, mode: 'insensitive' } } },
        { profile: { tagline: { contains: q, mode: 'insensitive' } } },
        { profile: { bio: { contains: q, mode: 'insensitive' } } },
        { categories: { some: { category: { name: { contains: q, mode: 'insensitive' } } } } },
      ];
    }

    if (query.category && query.category !== 'all') {
      where.categories = { some: { category: { slug: query.category } } };
    }

    if (query.language && query.language !== 'all') {
      where.profile = { is: { languages: { has: query.language } } };
    }

    if (query.minPrice || query.maxPrice) {
      where.coinsPerMinute = {
        ...(query.minPrice ? { gte: Number(query.minPrice) } : {}),
        ...(query.maxPrice ? { lte: Number(query.maxPrice) } : {}),
      };
    }

    if (query.onlineOnly === 'true') where.isOnline = true;
    if (query.availableOnly === 'true') {
      where.isOnline = true;
      where.isAvailable = true;
      where.inCall = false;
    }
    if (query.minRating) {
      where.averageRating = { gte: Number(query.minRating) };
    }
    if (query.featured === 'true') where.isFeatured = true;
    if (query.trending === 'true') where.isTrending = true;

    let orderBy: Prisma.InfluencerOrderByWithRelationInput[] = [{ isOnline: 'desc' }, { popularityScore: 'desc' }];
    switch (query.sort) {
      case 'price_asc':
        orderBy = [{ coinsPerMinute: 'asc' }];
        break;
      case 'price_desc':
        orderBy = [{ coinsPerMinute: 'desc' }];
        break;
      case 'rating':
        orderBy = [{ averageRating: 'desc' }, { totalReviews: 'desc' }];
        break;
      case 'newest':
        orderBy = [{ createdAt: 'desc' }];
        break;
      case 'calls':
        orderBy = [{ totalCalls: 'desc' }];
        break;
      case 'online':
        orderBy = [{ isOnline: 'desc' }, { isAvailable: 'desc' }, { popularityScore: 'desc' }];
        break;
      default:
        orderBy = [{ isOnline: 'desc' }, { popularityScore: 'desc' }];
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(query.limit || 24)));

    const [items, total] = await Promise.all([
      this.prisma.influencer.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          profile: true,
          categories: { include: { category: true } },
        },
      }),
      this.prisma.influencer.count({ where }),
    ]);

    return {
      items: items.map((inf) => ({
        ...inf,
        averageRating: Number(inf.averageRating),
        categories: inf.categories.map((c) => c.category),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getByIdOrUsername(idOrUsername: string) {
    const inf = await this.prisma.influencer.findFirst({
      where: {
        OR: [{ id: idOrUsername }, { username: idOrUsername }],
      },
      include: {
        profile: true,
        categories: { include: { category: true } },
        media: { orderBy: { sortOrder: 'asc' } },
        availability: { where: { isActive: true }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
        reviews: {
          where: { isVisible: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            user: {
              select: {
                id: true,
                profile: { select: { fullName: true, displayName: true, avatarUrl: true } },
              },
            },
          },
        },
      },
    });
    if (!inf) throw new NotFoundException('Influencer not found');
    const [minRate, maxRate] = await Promise.all([
      this.settings.getNumber('min_call_rate_coins', 5),
      this.settings.getNumber('max_call_rate_coins', 500),
    ]);

    return {
      ...inf,
      averageRating: Number(inf.averageRating),
      categories: inf.categories.map((c) => c.category),
      platformRateLimits: { minRate, maxRate },
    };
  }

  private async getInfluencerByUserId(userId: string) {
    const inf = await this.prisma.influencer.findUnique({ where: { userId } });
    if (!inf) throw new NotFoundException('Influencer profile not found for this account');
    return inf;
  }

  async getMyDashboard(userId: string) {
    const inf = await this.prisma.influencer.findUnique({
      where: { userId },
      include: {
        profile: true,
        categories: { include: { category: true } },
        availability: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
        media: { orderBy: { sortOrder: 'asc' } },
        pricingHistory: { orderBy: { createdAt: 'desc' }, take: 20 },
        verificationDocs: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!inf) throw new NotFoundException('Influencer profile not found');

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);

    const [totalAgg, todayAgg, monthAgg, pendingAgg, paidAgg, pendingCallCount, recentCalls, limits] = await Promise.all([
      this.prisma.influencerEarning.aggregate({
        where: { influencerId: inf.id },
        _sum: { grossCoins: true, platformCoins: true, netCoins: true, netAmountInr: true },
      }),
      this.prisma.influencerEarning.aggregate({
        where: { influencerId: inf.id, createdAt: { gte: startOfToday } },
        _sum: { netCoins: true, netAmountInr: true },
      }),
      this.prisma.influencerEarning.aggregate({
        where: { influencerId: inf.id, createdAt: { gte: startOfMonth } },
        _sum: { netCoins: true, netAmountInr: true },
      }),
      this.prisma.influencerEarning.aggregate({
        where: { influencerId: inf.id, isSettled: false },
        _sum: { netCoins: true, netAmountInr: true },
      }),
      this.prisma.influencerPayout.aggregate({
        where: { influencerId: inf.id, status: 'PAID' },
        _sum: { coinsRequested: true, netPayoutInr: true },
      }),
      this.prisma.videoCall.count({
        where: { influencerId: inf.id, status: { in: ['REQUESTED', 'RINGING'] } },
      }),
      this.prisma.videoCall.findMany({
        where: { influencerId: inf.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: {
          user: { select: { id: true, profile: { select: { fullName: true, avatarUrl: true } } } },
          earning: true,
        },
      }),
      Promise.all([
        this.settings.getNumber('min_call_rate_coins', 5),
        this.settings.getNumber('max_call_rate_coins', 500),
        this.settings.getNumber('default_platform_commission_pct', 30),
        this.settings.getNumber('coin_accounting_value_inr', 0.8),
      ]),
    ]);

    const activeCommission = await this.prisma.influencerCommission.findFirst({
      where: { influencerId: inf.id, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    return {
      influencer: {
        ...inf,
        averageRating: Number(inf.averageRating),
        categories: inf.categories.map((c) => c.category),
      },
      stats: {
        totalCoinsGenerated: totalAgg._sum.grossCoins ?? 0,
        totalPlatformCoins: totalAgg._sum.platformCoins ?? 0,
        totalNetCoins: totalAgg._sum.netCoins ?? 0,
        totalEarningsInr: Number(totalAgg._sum.netAmountInr ?? 0),
        todayCoins: todayAgg._sum.netCoins ?? 0,
        todayEarningsInr: Number(todayAgg._sum.netAmountInr ?? 0),
        monthCoins: monthAgg._sum.netCoins ?? 0,
        monthEarningsInr: Number(monthAgg._sum.netAmountInr ?? 0),
        pendingCoins: pendingAgg._sum.netCoins ?? 0,
        pendingEarningsInr: Number(pendingAgg._sum.netAmountInr ?? 0),
        paidCoins: paidAgg._sum.coinsRequested ?? 0,
        paidInr: Number(paidAgg._sum.netPayoutInr ?? 0),
        pendingIncomingCalls: pendingCallCount,
      },
      pricingRules: {
        minRate: limits[0],
        maxRate: limits[1],
        commissionPct: activeCommission ? Number(activeCommission.commissionPct) : limits[2],
        coinAccountingValueInr: limits[3],
        pricingLocked: inf.pricingLocked,
      },
      recentCalls,
    };
  }

  async updateProfile(userId: string, dto: UpdateInfluencerProfileDto) {
    const inf = await this.getInfluencerByUserId(userId);
    await this.prisma.influencerProfile.update({
      where: { influencerId: inf.id },
      data: {
        ...(dto.stageName !== undefined ? { stageName: dto.stageName } : {}),
        ...(dto.tagline !== undefined ? { tagline: dto.tagline } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
        ...(dto.coverUrl !== undefined ? { coverUrl: dto.coverUrl } : {}),
        ...(dto.city !== undefined ? { city: dto.city } : {}),
        ...(dto.languages !== undefined ? { languages: dto.languages } : {}),
        ...(dto.socialLinks !== undefined ? { socialLinks: dto.socialLinks } : {}),
      },
    });

    if (dto.categorySlugs) {
      const cats = await this.prisma.category.findMany({ where: { slug: { in: dto.categorySlugs } } });
      await this.prisma.$transaction([
        this.prisma.influencerCategory.deleteMany({ where: { influencerId: inf.id } }),
        ...cats.map((c, idx) =>
          this.prisma.influencerCategory.create({
            data: { influencerId: inf.id, categoryId: c.id, isPrimary: idx === 0 },
          }),
        ),
      ]);
    }

    return this.getByIdOrUsername(inf.id);
  }

  async updatePricing(userId: string, dto: UpdatePricingDto) {
    const inf = await this.getInfluencerByUserId(userId);
    if (inf.pricingLocked) {
      throw new ForbiddenException('Your pricing is currently locked by an administrator');
    }

    const minRate = await this.settings.getNumber('min_call_rate_coins', 5);
    const maxRate = await this.settings.getNumber('max_call_rate_coins', 500);
    if (dto.coinsPerMinute < minRate || dto.coinsPerMinute > maxRate) {
      throw new BadRequestException(`Calling price must be between ${minRate} and ${maxRate} coins/minute`);
    }

    const newMinDur = dto.minCallMinutes ?? inf.minCallMinutes;
    const newMaxDur = dto.maxCallMinutes ?? inf.maxCallMinutes;
    if (newMinDur > newMaxDur) {
      throw new BadRequestException('Minimum call duration cannot exceed maximum call duration');
    }

    // IMPORTANT: Ongoing calls retain their original agreedCoinsPerMinute snapshot!
    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.influencer.update({
        where: { id: inf.id },
        data: {
          coinsPerMinute: dto.coinsPerMinute,
          minCallMinutes: newMinDur,
          maxCallMinutes: newMaxDur,
        },
      });
      await tx.influencerPricingHistory.create({
        data: {
          influencerId: inf.id,
          previousRate: inf.coinsPerMinute,
          newRate: dto.coinsPerMinute,
          minCallMinutes: newMinDur,
          maxCallMinutes: newMaxDur,
          changedByUserId: userId,
          isAdminOverride: false,
          reason: dto.reason || 'Creator updated calling rate',
        },
      });
      return res;
    });

    await this.audit.log({
      actorId: userId,
      action: 'INFLUENCER_PRICING_UPDATED',
      entityType: 'INFLUENCER',
      entityId: inf.id,
      details: { previousRate: inf.coinsPerMinute, newRate: dto.coinsPerMinute },
    });

    return {
      ok: true,
      coinsPerMinute: updated.coinsPerMinute,
      minCallMinutes: updated.minCallMinutes,
      maxCallMinutes: updated.maxCallMinutes,
      note: 'Updated rate applies to all new calls. Any ongoing calls keep their agreed rate.',
    };
  }

  async getPricingHistory(userId: string) {
    const inf = await this.getInfluencerByUserId(userId);
    return this.prisma.influencerPricingHistory.findMany({
      where: { influencerId: inf.id },
      orderBy: { createdAt: 'desc' },
      include: { changedBy: { select: { id: true, email: true, profile: { select: { fullName: true } } } } },
    });
  }

  async updateAvailability(userId: string, dto: UpdateAvailabilityDto) {
    const inf = await this.getInfluencerByUserId(userId);

    const updated = await this.prisma.influencer.update({
      where: { id: inf.id },
      data: {
        ...(dto.isOnline !== undefined ? { isOnline: dto.isOnline, ...(dto.isOnline ? { lastOnlineAt: new Date() } : {}) } : {}),
        ...(dto.isAvailable !== undefined ? { isAvailable: dto.isAvailable } : {}),
      },
    });

    if (dto.slots) {
      await this.prisma.$transaction([
        this.prisma.influencerAvailability.deleteMany({
          where: { influencerId: inf.id, specificDate: null },
        }),
        ...dto.slots.map((s) =>
          this.prisma.influencerAvailability.create({
            data: {
              influencerId: inf.id,
              dayOfWeek: s.dayOfWeek,
              specificDate: null,
              startTime: s.startTime,
              endTime: s.endTime,
              timezone: s.timezone || 'Asia/Kolkata',
              isActive: s.isActive ?? true,
              isBlocked: false,
              label: s.label || null,
            },
          }),
        ),
      ]);
    }

    if (dto.customDates) {
      await this.prisma.$transaction([
        this.prisma.influencerAvailability.deleteMany({
          where: { influencerId: inf.id, specificDate: { not: null } },
        }),
        ...dto.customDates
          .filter((d) => !!d.specificDate)
          .map((d) => {
            const parsedDay = new Date(`${d.specificDate}T12:00:00`).getDay();
            return this.prisma.influencerAvailability.create({
              data: {
                influencerId: inf.id,
                dayOfWeek: Number.isNaN(parsedDay) ? d.dayOfWeek : parsedDay,
                specificDate: d.specificDate!,
                startTime: d.startTime || '00:00',
                endTime: d.endTime || '23:59',
                timezone: d.timezone || 'Asia/Kolkata',
                isActive: d.isActive ?? true,
                isBlocked: d.isBlocked ?? false,
                label: d.label || null,
              },
            });
          }),
      ]);
    }

    this.gateway.emitPresenceUpdate(inf.id, updated.isOnline, updated.isAvailable, updated.inCall);

    const availability = await this.prisma.influencerAvailability.findMany({
      where: { influencerId: inf.id },
      orderBy: [{ specificDate: 'asc' }, { dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });

    return {
      isOnline: updated.isOnline,
      isAvailable: updated.isAvailable,
      inCall: updated.inCall,
      availability,
    };
  }

  async addMedia(userId: string, dto: AddMediaDto) {
    const inf = await this.getInfluencerByUserId(userId);
    const count = await this.prisma.influencerMedia.count({ where: { influencerId: inf.id } });
    return this.prisma.influencerMedia.create({
      data: {
        influencerId: inf.id,
        type: dto.type,
        url: dto.url,
        thumbnailUrl: dto.thumbnailUrl,
        caption: dto.caption,
        sortOrder: count + 1,
      },
    });
  }

  async deleteMedia(userId: string, mediaId: string) {
    const inf = await this.getInfluencerByUserId(userId);
    await this.prisma.influencerMedia.deleteMany({
      where: { id: mediaId, influencerId: inf.id },
    });
    return { ok: true };
  }

  async addVerificationDocument(userId: string, docType: string, fileUrl: string) {
    const inf = await this.getInfluencerByUserId(userId);
    return this.prisma.influencerVerificationDocument.create({
      data: {
        influencerId: inf.id,
        docType: docType.toUpperCase(),
        fileUrl,
        status: 'PENDING',
      },
    });
  }
}
