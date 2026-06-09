import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Subscription } from 'rxjs';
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
  private heartbeatTimer?: NodeJS.Timeout;

  // Uptime tracking variables (timestamps in ms)
  private pumpOnSince: number | null = null;
  private aeratorOnSince: number | null = null;
  private systemOnlineSince: number | null = null;

  // Accumulated runtimes in ms
  private pumpUptimeAcc = 0;
  private aeratorUptimeAcc = 0;
  private systemUptimeAcc = 0;

  private state: DeviceState = {
    pump: false,
    aerator: false,
    mode: 'manual',
    online: false,
    lastHeartbeat: null,
    updatedAt: null,
    pumpUptime: 0,
    aeratorUptime: 0,
    systemUptime: 0,
  };

  constructor(
    private readonly mqttService: MqttService,
    private readonly appGateway: AppGateway,
    private readonly supabaseService: SupabaseService,
  ) {}

  onModuleInit() {
    this.subscription = this.mqttService.messages$.subscribe((message) => {
      try {
        if (message.topic === DEVICE_STATE_TOPIC) {
          this.handleDeviceState(message.payload);
        } else if (message.topic === 'aquarium/tank1/system/online') {
          this.handleSystemOnline(message.raw);
        } else if (message.topic === 'aquarium/tank1/system/heartbeat') {
          this.handleSystemHeartbeat(message.raw);
        } else if (message.topic === 'aquarium/tank1/state/mode') {
          this.handleSystemMode(message.payload);
        }
      } catch (error) {
        const err = error as Error;
        this.logger.error(`Error handling MQTT message: ${err.message}`);
      }
    });

    // Check heartbeat timeout every 10 seconds
    this.heartbeatTimer = setInterval(
      () => this.checkHeartbeatTimeout(),
      10000,
    );
  }

  getState(): DeviceState {
    const now = Date.now();
    return {
      ...this.state,
      pumpUptime:
        this.pumpUptimeAcc + (this.pumpOnSince ? now - this.pumpOnSince : 0),
      aeratorUptime:
        this.aeratorUptimeAcc +
        (this.aeratorOnSince ? now - this.aeratorOnSince : 0),
      systemUptime:
        this.systemUptimeAcc +
        (this.systemOnlineSince ? now - this.systemOnlineSince : 0),
    };
  }

  setPump(state: boolean) {
    return this.publishCommand(PUMP_COMMAND_TOPIC, { state });
  }

  setAerator(state: boolean) {
    return this.publishCommand(AERATOR_COMMAND_TOPIC, { state });
  }

  setMode(mode: 'auto' | 'manual') {
    return this.publishCommand('aquarium/tank1/command/mode', { mode });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
  }

  private handleDeviceState(payload: unknown) {
    if (!payload || typeof payload !== 'object') {
      this.logger.warn('Ignored invalid device state payload.');
      return;
    }

    const data = payload as Record<string, unknown>;
    const pumpActive = Boolean(data.pump);
    const aeratorActive = Boolean(data.aerator);
    const now = Date.now();

    // Pump Uptime transition
    if (pumpActive && !this.pumpOnSince) {
      this.pumpOnSince = now;
    } else if (!pumpActive && this.pumpOnSince) {
      this.pumpUptimeAcc += now - this.pumpOnSince;
      this.pumpOnSince = null;
    }

    // Aerator Uptime transition
    if (aeratorActive && !this.aeratorOnSince) {
      this.aeratorOnSince = now;
    } else if (!aeratorActive && this.aeratorOnSince) {
      this.aeratorUptimeAcc += now - this.aeratorOnSince;
      this.aeratorOnSince = null;
    }

    this.state.pump = pumpActive;
    this.state.aerator = aeratorActive;
    this.state.updatedAt = new Date().toISOString();

    this.emitState();

    // Save to Database
    void this.supabaseService.saveDeviceState({
      pump: pumpActive,
      aerator: aeratorActive,
    });
  }

  private handleSystemOnline(rawPayload: string) {
    const isOnline = rawPayload.trim().toLowerCase() === 'online';
    this.logger.log(`System online status: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);

    const now = Date.now();
    if (isOnline) {
      if (!this.state.online) {
        this.state.online = true;
        this.systemOnlineSince = now;
      }
      this.state.lastHeartbeat = new Date().toISOString();
    } else {
      if (this.state.online) {
        this.state.online = false;
        if (this.systemOnlineSince) {
          this.systemUptimeAcc += now - this.systemOnlineSince;
          this.systemOnlineSince = null;
        }
      }
    }

    this.state.updatedAt = new Date().toISOString();
    this.emitState();
  }

  private handleSystemHeartbeat(rawPayload: string) {
    const now = Date.now();
    this.state.lastHeartbeat = new Date().toISOString();

    if (!this.state.online) {
      this.logger.log('System went ONLINE via heartbeat.');
      this.state.online = true;
      this.systemOnlineSince = now;
    }

    this.state.updatedAt = new Date().toISOString();
    this.emitState();
  }

  private handleSystemMode(payload: unknown) {
    let newMode: 'auto' | 'manual' = 'manual';
    if (typeof payload === 'string') {
      newMode = payload.trim().toLowerCase() === 'auto' ? 'auto' : 'manual';
    } else if (payload && typeof payload === 'object') {
      const data = payload as Record<string, unknown>;
      newMode =
        String(data.mode).trim().toLowerCase() === 'auto' ? 'auto' : 'manual';
    }

    if (this.state.mode !== newMode) {
      this.state.mode = newMode;
      this.logger.log(`System mode updated to: ${newMode}`);
      this.state.updatedAt = new Date().toISOString();
      this.emitState();
    }
  }

  private checkHeartbeatTimeout() {
    if (!this.state.online || !this.state.lastHeartbeat) {
      return;
    }

    const last = new Date(this.state.lastHeartbeat).getTime();
    const now = Date.now();

    // 30 seconds timeout
    if (now - last > 30000) {
      this.logger.warn(
        'System heartbeat timeout! Setting system status to OFFLINE.',
      );
      this.state.online = false;
      if (this.systemOnlineSince) {
        this.systemUptimeAcc += now - this.systemOnlineSince;
        this.systemOnlineSince = null;
      }
      this.state.updatedAt = new Date().toISOString();
      this.emitState();
    }
  }

  private emitState() {
    this.appGateway.emitDevicesState(this.getState());
  }

  private publishCommand(topic: string, payload: unknown) {
    return {
      topic,
      payload,
      published: this.mqttService.publish(topic, payload),
    };
  }
}
