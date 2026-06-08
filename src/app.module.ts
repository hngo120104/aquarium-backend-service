import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DevicesModule } from './devices/devices.module';
import { MqttModule } from './mqtt/mqtt.module';
import { TelegramModule } from './telegram/telegram.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    MqttModule,
    TelemetryModule,
    DevicesModule,
    TelegramModule,
    SupabaseModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
