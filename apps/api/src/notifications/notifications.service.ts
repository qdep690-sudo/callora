import { Injectable } from '@nestjs/common';
import { NotificationType, RoleName } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from './events.gateway';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: EventsGateway,
  ) {}

  async send(params: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    data?: Record<string, any>;
  }) {
    const notification = await this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        message: params.message,
        data: params.data ?? undefined,
      },
    });
    this.gateway.emitToUser(params.userId, 'notification', notification);
    return notification;
  }

  async notifyAdmins(params: {
    type: NotificationType;
    title: string;
    message: string;
    data?: Record<string, any>;
  }) {
    const admins = await this.prisma.user.findMany({
      where: { role: { name: RoleName.ADMIN }, status: 'ACTIVE' },
      select: { id: true },
    });
    for (const admin of admins) {
      await this.send({ userId: admin.id, ...params });
    }
    this.gateway.emitToAdmins('admin:notification', params);
  }

  async listForUser(userId: string, unreadOnly = false) {
    const items = await this.prisma.notification.findMany({
      where: {
        userId,
        ...(unreadOnly ? { isRead: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const unreadCount = await this.prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { items, unreadCount };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true, readAt: new Date() },
    });
    return { ok: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { ok: true };
  }
}
