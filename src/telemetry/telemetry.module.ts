import { Module } from '@nestjs/common';
import { MqttModule } from '../mqtt/mqtt.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { TelemetryService } from './telemetry.service';

@Module({
  imports: [MqttModule, RealtimeModule],
  providers: [TelemetryService],
  exports: [TelemetryService],
})
export class TelemetryModule {}
