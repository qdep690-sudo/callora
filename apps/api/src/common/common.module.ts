import { Global, Module } from '@nestjs/common';
import { AuditService, SettingsService } from './platform.services';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [SettingsService, AuditService, StorageService],
  exports: [SettingsService, AuditService, StorageService],
})
export class CommonModule {}
