import { Module } from '@nestjs/common';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';
import { LiveKitService } from './livekit.service';
import { BillingEngineService } from './billing-engine.service';

@Module({
  controllers: [CallsController],
  providers: [CallsService, LiveKitService, BillingEngineService],
  exports: [CallsService, BillingEngineService, LiveKitService],
})
export class CallsModule {}
