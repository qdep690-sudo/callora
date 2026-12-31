import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';

@WebSocketGateway({
  cors: {
    origin: (origin, cb) => cb(null, true),
    credentials: true,
  },
  namespace: '/ws',
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(EventsGateway.name);
  private readonly userSockets = new Map<string, Set<string>>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string) ||
        (client.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '') as string);
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_ACCESS_SECRET || 'callora-dev-access-secret',
      });
      const userId = payload.sub as string;
      client.data.userId = userId;
      client.data.role = payload.role;
      client.join(`user:${userId}`);
      if (payload.role === 'ADMIN') {
        client.join('admins');
      }

      const sockets = this.userSockets.get(userId) || new Set<string>();
      sockets.add(client.id);
      this.userSockets.set(userId, sockets);

      this.logger.debug(`WS connected: user=${userId} socket=${client.id}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data?.userId as string | undefined;
    if (!userId) return;
    const sockets = this.userSockets.get(userId);
    if (sockets) {
      sockets.delete(client.id);
      if (sockets.size === 0) {
        this.userSockets.delete(userId);
      }
    }
  }

  isUserConnected(userId: string): boolean {
    const set = this.userSockets.get(userId);
    return !!set && set.size > 0;
  }

  emitToUser(userId: string, event: string, payload: any) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToAdmins(event: string, payload: any) {
    this.server?.to('admins').emit(event, payload);
  }

  emitToCall(callId: string, event: string, payload: any) {
    this.server?.to(`call:${callId}`).emit(event, payload);
  }

  emitPresenceUpdate(influencerId: string, isOnline: boolean, isAvailable: boolean, inCall: boolean) {
    this.server?.emit('presence:influencer', { influencerId, isOnline, isAvailable, inCall });
  }

  @SubscribeMessage('call:join_room')
  async handleJoinCallRoom(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string }) {
    const userId = client.data?.userId;
    if (!userId || !data?.callId) return { ok: false };
    const call = await this.prisma.videoCall.findUnique({
      where: { id: data.callId },
      include: { influencer: true },
    });
    if (!call) return { ok: false };
    if (call.userId !== userId && call.influencer.userId !== userId && client.data.role !== 'ADMIN') {
      return { ok: false };
    }
    client.join(`call:${data.callId}`);
    return { ok: true };
  }

  @SubscribeMessage('call:leave_room')
  handleLeaveCallRoom(@ConnectedSocket() client: Socket, @MessageBody() data: { callId: string }) {
    if (data?.callId) {
      client.leave(`call:${data.callId}`);
    }
    return { ok: true };
  }

  // WebRTC SDP / ICE signaling relay (used when LiveKit external server is not configured)
  @SubscribeMessage('webrtc:signal')
  handleWebRtcSignal(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { callId: string; type: 'ready' | 'offer' | 'answer' | 'ice-candidate'; payload?: any },
  ) {
    if (!data?.callId || !client.data?.userId) return;
    client.to(`call:${data.callId}`).emit('webrtc:signal', {
      fromUserId: client.data.userId,
      type: data.type,
      payload: data.payload,
    });
  }
}
