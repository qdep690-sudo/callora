import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getNumber(key: string, fallback: number): Promise<number> {
    const setting = await this.prisma.adminSetting.findUnique({ where: { key } });
    if (!setting) return fallback;
    const val = Number(setting.value);
    return Number.isFinite(val) ? val : fallback;
  }

  async getString(key: string, fallback: string): Promise<string> {
    const setting = await this.prisma.adminSetting.findUnique({ where: { key } });
    if (!setting || setting.value === null || setting.value === undefined) return fallback;
    return String(setting.value);
  }

  async getAll() {
    return this.prisma.adminSetting.findMany({ orderBy: { key: 'asc' } });
  }

  async upsert(key: string, value: any, description?: string) {
    return this.prisma.adminSetting.upsert({
      where: { key },
      update: { value, ...(description ? { description } : {}) },
      create: { key, value, description },
    });
  }
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(params: {
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, any>;
    ipAddress?: string;
    userAgent?: string;
  }) {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: params.actorId ?? null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId ?? null,
          details: params.details ?? undefined,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
        },
      });
    } catch {
      // Never break business flow if audit insert transiently fails
    }
  }
}
