import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InfluencerApprovalStatus, NotificationType, OtpChannel, OtpPurpose, RoleName } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { generateOtpCode, generateReferralCode, sha256 } from '../common/crypto.util';
import { AuditService, SettingsService } from '../common/platform.services';
import { NotificationsService } from '../notifications/notifications.service';
import { GoogleAuthDto, LoginDto, RegisterDto, RequestOtpDto, ResetPasswordDto, UpdateUserProfileDto, VerifyOtpDto } from './auth.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  private async issueTokens(user: { id: string; email: string | null; phone: string | null; role: RoleName }, meta?: { ip?: string; userAgent?: string }) {
    const accessSecret = process.env.JWT_ACCESS_SECRET || 'callora-dev-access-secret';
    const refreshSecret = process.env.JWT_REFRESH_SECRET || 'callora-dev-refresh-secret';

    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      { secret: accessSecret, expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' },
    );

    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, type: 'refresh', jti: `${Date.now()}-${Math.random()}` },
      { secret: refreshSecret, expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' },
    );

    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: sha256(refreshToken),
        ipAddress: meta?.ip,
        userAgent: meta?.userAgent,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return { accessToken, refreshToken };
  }

  private async formatUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: true,
        profile: true,
        wallet: true,
        influencer: {
          include: {
            profile: true,
            categories: { include: { category: true } },
          },
        },
      },
    });
    if (!user) return null;
    const { passwordHash, ...safe } = user;
    return {
      ...safe,
      role: user.role.name,
    };
  }

  async register(dto: RegisterDto, meta?: { ip?: string; userAgent?: string }) {
    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone number is required');
    }

    const desiredRole = dto.role === RoleName.INFLUENCER ? RoleName.INFLUENCER : RoleName.USER;
    if (dto.email) {
      const exists = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
      if (exists) throw new ConflictException('Email is already registered');
    }
    if (dto.phone) {
      const exists = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
      if (exists) throw new ConflictException('Phone number is already registered');
    }

    const role = await this.prisma.role.findUnique({ where: { name: desiredRole } });
    if (!role) throw new BadRequestException('Role configuration missing');

    // Check referral code
    let referrerId: string | null = null;
    if (dto.referralCode) {
      const refUser = await this.prisma.user.findUnique({ where: { referralCode: dto.referralCode.trim().toUpperCase() } });
      if (refUser) referrerId = refUser.id;
    }

    // Validate influencer rate limits
    const minRate = await this.settings.getNumber('min_call_rate_coins', 5);
    const maxRate = await this.settings.getNumber('max_call_rate_coins', 500);
    const initialRate = dto.coinsPerMinute ?? 25;
    if (desiredRole === RoleName.INFLUENCER && (initialRate < minRate || initialRate > maxRate)) {
      throw new BadRequestException(`Calling rate must be between ${minRate} and ${maxRate} coins/minute`);
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const referralCode = generateReferralCode(dto.fullName);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email ? dto.email.toLowerCase() : null,
          phone: dto.phone || null,
          passwordHash,
          roleId: role.id,
          referralCode,
          referredById: referrerId,
          lastLoginAt: new Date(),
          profile: {
            create: {
              fullName: dto.fullName,
              displayName: dto.fullName,
              bio: dto.bio || null,
              language: dto.languages?.[0] || 'English',
            },
          },
          wallet: {
            create: { balanceCoins: 0 },
          },
        },
      });

      if (referrerId) {
        const bonus = await this.settings.getNumber('referral_bonus_referrer', 50);
        await tx.referral.create({
          data: {
            referrerId,
            refereeId: user.id,
            referralCode: dto.referralCode!.trim().toUpperCase(),
            bonusCoins: bonus,
            status: 'PENDING',
          },
        });
      }

      if (desiredRole === RoleName.INFLUENCER) {
        const baseUsername = (dto.username || dto.fullName.toLowerCase().replace(/[^a-z0-9]/g, '')).slice(0, 20) || 'creator';
        let username = baseUsername;
        const existingUsername = await tx.influencer.findUnique({ where: { username } });
        if (existingUsername) {
          username = `${baseUsername}${Math.floor(100 + Math.random() * 900)}`;
        }

        const influencer = await tx.influencer.create({
          data: {
            userId: user.id,
            username,
            approvalStatus: InfluencerApprovalStatus.PENDING,
            coinsPerMinute: initialRate,
            minCallMinutes: 1,
            maxCallMinutes: 60,
            profile: {
              create: {
                stageName: dto.fullName,
                bio: dto.bio || 'New creator on Callora',
                languages: dto.languages?.length ? dto.languages : ['English'],
              },
            },
          },
        });

        await tx.influencerPricingHistory.create({
          data: {
            influencerId: influencer.id,
            previousRate: 0,
            newRate: initialRate,
            minCallMinutes: 1,
            maxCallMinutes: 60,
            changedByUserId: user.id,
            reason: 'Initial rate upon registration',
          },
        });

        if (dto.categorySlugs?.length) {
          const cats = await tx.category.findMany({ where: { slug: { in: dto.categorySlugs } } });
          for (let i = 0; i < cats.length; i++) {
            await tx.influencerCategory.create({
              data: { influencerId: influencer.id, categoryId: cats[i].id, isPrimary: i === 0 },
            });
          }
        }
      }

      return user;
    });

    await this.notifications.send({
      userId: created.id,
      type: NotificationType.REGISTRATION,
      title: 'Welcome to Callora!',
      message:
        desiredRole === RoleName.INFLUENCER
          ? 'Your creator profile has been submitted for admin approval. You can configure your rate and availability while pending.'
          : 'Your account is ready. Recharge coins to start live 1-to-1 video calls with creators!',
    });

    if (desiredRole === RoleName.INFLUENCER) {
      await this.notifications.notifyAdmins({
        type: NotificationType.INFLUENCER_APPLICATION,
        title: 'New Influencer Application',
        message: `${dto.fullName} applied to join as an influencer at ${initialRate} coins/min.`,
        data: { userId: created.id },
      });
    }

    await this.audit.log({
      actorId: created.id,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: created.id,
      details: { role: desiredRole },
      ipAddress: meta?.ip,
      userAgent: meta?.userAgent,
    });

    const tokens = await this.issueTokens({ id: created.id, email: created.email, phone: created.phone, role: desiredRole }, meta);
    const user = await this.formatUser(created.id);
    return { user, ...tokens };
  }

  async login(dto: LoginDto, meta?: { ip?: string; userAgent?: string }) {
    const id = dto.identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: id.toLowerCase() }, { phone: id }],
      },
      include: { role: true },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.status === 'BLOCKED') {
      throw new UnauthorizedException('Your account has been suspended. Please contact support.');
    }

    const match = await bcrypt.compare(dto.password, user.passwordHash);
    if (!match) {
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const tokens = await this.issueTokens({ id: user.id, email: user.email, phone: user.phone, role: user.role.name }, meta);
    const formatted = await this.formatUser(user.id);

    await this.audit.log({
      actorId: user.id,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return { user: formatted, ...tokens };
  }

  async refresh(refreshToken: string, meta?: { ip?: string; userAgent?: string }) {
    if (!refreshToken) throw new UnauthorizedException('Refresh token missing');
    try {
      const payload = await this.jwt.verifyAsync(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || 'callora-dev-refresh-secret',
      });
      const tokenHash = sha256(refreshToken);
      const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: tokenHash } });
      if (!session || session.revokedAt || session.expiresAt < new Date()) {
        throw new UnauthorizedException('Session expired or revoked');
      }

      // Rotate session token
      await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });

      const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { role: true } });
      if (!user || user.status === 'BLOCKED') throw new UnauthorizedException('Account inactive');

      const tokens = await this.issueTokens({ id: user.id, email: user.email, phone: user.phone, role: user.role.name }, meta);
      return { user: await this.formatUser(user.id), ...tokens };
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.session.updateMany({
        where: { refreshTokenHash: sha256(refreshToken) },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async requestOtp(dto: RequestOtpDto) {
    const target = dto.channel === OtpChannel.EMAIL ? dto.target.toLowerCase() : dto.target.trim();
    const code = generateOtpCode();
    const expiresMin = Number(process.env.OTP_EXPIRES_MINUTES || 10);

    const existingUser = await this.prisma.user.findFirst({
      where: dto.channel === OtpChannel.EMAIL ? { email: target } : { phone: target },
    });

    await this.prisma.otpVerification.create({
      data: {
        userId: existingUser?.id ?? null,
        target,
        channel: dto.channel,
        purpose: dto.purpose,
        codeHash: sha256(code),
        expiresAt: new Date(Date.now() + expiresMin * 60 * 1000),
      },
    });

    // In production wire Twilio/MSG91/SES here. In dev/test log clearly.
    const exposeDevOtp = process.env.NODE_ENV !== 'production';
    this.logger.log(`[OTP:${dto.channel}:${dto.purpose}] target=${target} code=${code}`);

    return {
      ok: true,
      message: `OTP sent via ${dto.channel}`,
      expiresInMinutes: expiresMin,
      ...(exposeDevOtp ? { devOtp: code } : {}),
    };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const target = dto.target.includes('@') ? dto.target.toLowerCase() : dto.target.trim();
    const otp = await this.prisma.otpVerification.findFirst({
      where: {
        target,
        purpose: dto.purpose,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp) throw new BadRequestException('OTP expired or not found');
    if (otp.attempts >= otp.maxAttempts) throw new BadRequestException('Maximum OTP attempts exceeded');

    if (otp.codeHash !== sha256(dto.code.trim())) {
      await this.prisma.otpVerification.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid OTP code');
    }

    await this.prisma.otpVerification.update({
      where: { id: otp.id },
      data: { consumedAt: new Date() },
    });

    if (otp.userId) {
      if (otp.channel === OtpChannel.EMAIL) {
        await this.prisma.user.update({ where: { id: otp.userId }, data: { emailVerified: true } });
      } else {
        await this.prisma.user.update({ where: { id: otp.userId }, data: { phoneVerified: true } });
      }
    }

    return { ok: true, verified: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const target = dto.target.includes('@') ? dto.target.toLowerCase() : dto.target.trim();
    await this.verifyOtp({ target, code: dto.code, purpose: OtpPurpose.PASSWORD_RESET });
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: target }, { phone: target }] },
    });
    if (!user) throw new BadRequestException('Account not found');

    const hash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } }),
      this.prisma.session.updateMany({ where: { userId: user.id }, data: { revokedAt: new Date() } }),
    ]);

    return { ok: true, message: 'Password reset successfully' };
  }

  async googleAuth(dto: GoogleAuthDto, meta?: { ip?: string; userAgent?: string }) {
    // Verify Google ID token using Google's tokeninfo endpoint when configured
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(dto.idToken)}`).catch(() => null);
    if (!res || !res.ok) {
      throw new UnauthorizedException('Invalid Google ID token');
    }
    const payload: any = await res.json();
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (clientId && payload.aud !== clientId) {
      throw new UnauthorizedException('Google token audience mismatch');
    }

    const email = String(payload.email || '').toLowerCase();
    const googleId = String(payload.sub || '');
    if (!email || !googleId) throw new UnauthorizedException('Google profile incomplete');

    let user = await this.prisma.user.findFirst({
      where: { OR: [{ googleId }, { email }] },
      include: { role: true },
    });

    if (!user) {
      const roleName = dto.role === RoleName.INFLUENCER ? RoleName.INFLUENCER : RoleName.USER;
      const role = await this.prisma.role.findUnique({ where: { name: roleName } });
      if (!role) throw new BadRequestException('Role missing');
      user = await this.prisma.user.create({
        data: {
          email,
          googleId,
          emailVerified: true,
          roleId: role.id,
          referralCode: generateReferralCode(payload.name || email.split('@')[0]),
          profile: {
            create: {
              fullName: payload.name || email.split('@')[0],
              displayName: payload.given_name || payload.name,
              avatarUrl: payload.picture || null,
            },
          },
          wallet: { create: { balanceCoins: 0 } },
        },
        include: { role: true },
      });
    } else if (!user.googleId) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId, emailVerified: true },
        include: { role: true },
      });
    }

    const tokens = await this.issueTokens({ id: user.id, email: user.email, phone: user.phone, role: user.role.name }, meta);
    return { user: await this.formatUser(user.id), ...tokens };
  }

  async getMe(userId: string) {
    return this.formatUser(userId);
  }

  async updateProfile(userId: string, dto: UpdateUserProfileDto) {
    await this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
        ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        ...(dto.city !== undefined ? { city: dto.city } : {}),
        ...(dto.language !== undefined ? { language: dto.language } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
      },
      create: {
        userId,
        fullName: dto.fullName || 'User',
        displayName: dto.displayName,
        bio: dto.bio,
        city: dto.city,
        language: dto.language || 'English',
        avatarUrl: dto.avatarUrl,
      },
    });
    return this.formatUser(userId);
  }
}
