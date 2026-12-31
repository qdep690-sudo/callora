import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';

function extractFromCookieOrHeader(req: Request): string | null {
  const fromHeader = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  if (fromHeader) return fromHeader;
  if (req?.cookies?.callora_access) return req.cookies.callora_access;
  return null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: extractFromCookieOrHeader,
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET || 'callora-dev-access-secret',
    });
  }

  async validate(payload: { sub: string; role: string }): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { role: true, influencer: { select: { id: true } } },
    });
    if (!user || user.status === 'BLOCKED' || user.status === 'DELETED') {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      role: user.role.name,
      influencerId: user.influencer?.id ?? null,
    };
  }
}
