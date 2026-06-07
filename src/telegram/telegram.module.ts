import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module';
import { TelemetryModule } from '../telemetry/telemetry.module';
import { TelegramService } from './telegram.service';

@Module({
  imports: [DevicesModule, TelemetryModule],
  providers: [TelegramService],
})
export class TelegramModule {}
