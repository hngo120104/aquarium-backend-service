import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { filter, Subscription } from 'rxjs';
import { AppGateway } from '../app.gateway';
import { MqttService } from '../mqtt/mqtt.service';
import { SupabaseService } from '../supabase/supabase.service';
import { DeviceState } from './device-state';

const DEVICE_STATE_TOPIC = 'aquarium/tank1/state/devices';
const PUMP_COMMAND_TOPIC = 'aquarium/tank1/command/pump';
const AERATOR_COMMAND_TOPIC = 'aquarium/tank1/command/aerator';

@Injectable()
export class DevicesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DevicesService.name);
  private subscription?: Subscription;
  private state: DeviceState = {
    pump: false,
    aerator: false,
    updatedAt: null,
  };

  constructor(
    private readonly mqttService: MqttService,
    private readonly appGateway: AppGateway,
    private readonly supabaseService: SupabaseService,
  ) {}

  onModuleInit() {
    this.subscription = this.mqttService.messages$
      .pipe(filter((message) => message.topic === DEVICE_STATE_TOPIC))
      .subscribe((message) => this.handleDeviceState(message.payload));
  }

  getState() {
    return this.state;
  }

  setPump(state: boolean) {
    return this.publishCommand(PUMP_COMMAND_TOPIC, { state });
  }

  setAerator(state: boolean) {
    return this.publishCommand(AERATOR_COMMAND_TOPIC, { state });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  private handleDeviceState(payload: unknown) {
    if (!payload || typeof payload !== 'object') {
      this.logger.warn('Ignored invalid device state payload.');
      return;
    }

    const data = payload as Record<string, unknown>;
    this.state = {
      pump: Boolean(data.pump),
      aerator: Boolean(data.aerator),
      updatedAt: new Date().toISOString(),
    };
    this.appGateway.emitDevicesState(this.state);

    // Save state update to database
    void this.supabaseService.saveDeviceState({
      pump: this.state.pump,
      aerator: this.state.aerator,
    });
  }

  private publishCommand(topic: string, payload: { state: boolean }) {
    return {
      topic,
      payload,
      published: this.mqttService.publish(topic, payload),
    };
  }
}
