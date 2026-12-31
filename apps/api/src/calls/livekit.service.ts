import { Injectable, Logger } from '@nestjs/common';
import { AccessToken } from 'livekit-server-sdk';

@Injectable()
export class LiveKitService {
  private readonly logger = new Logger(LiveKitService.name);
  private readonly url: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor() {
    this.url = process.env.LIVEKIT_URL || '';
    this.apiKey = process.env.LIVEKIT_API_KEY || '';
    this.apiSecret = process.env.LIVEKIT_API_SECRET || '';

    if (this.isConfigured()) {
      this.logger.log(`LiveKit configured at ${this.url}`);
    } else {
      this.logger.warn('LiveKit credentials not set — using built-in WebRTC signaling fallback for video calls');
    }
  }

  isConfigured(): boolean {
    return Boolean(this.url && this.apiKey && this.apiSecret);
  }

  async createRoomCredentials(params: {
    roomName: string;
    participantIdentity: string;
    participantName: string;
  }): Promise<{
    provider: 'livekit' | 'webrtc_fallback';
    url: string | null;
    token: string | null;
    roomName: string;
  }> {
    if (!this.isConfigured()) {
      return {
        provider: 'webrtc_fallback',
        url: null,
        token: null,
        roomName: params.roomName,
      };
    }

    const at = new AccessToken(this.apiKey, this.apiSecret, {
      identity: params.participantIdentity,
      name: params.participantName,
      ttl: '2h',
    });

    at.addGrant({
      room: params.roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();
    return {
      provider: 'livekit',
      url: this.url,
      token,
      roomName: params.roomName,
    };
  }
}
