import { Module } from '@nestjs/common';
import { MqttModule } from '../mqtt/mqtt.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { DevicesService } from './devices.service';

@Module({
  imports: [MqttModule, RealtimeModule],
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}
