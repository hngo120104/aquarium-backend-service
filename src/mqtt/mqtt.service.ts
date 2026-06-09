import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import mqtt, { MqttClient } from 'mqtt';
import { Observable, Subject } from 'rxjs';
import { MqttMessage } from './mqtt-message';

@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttService.name);
  private readonly messageSubject = new Subject<MqttMessage>();
  private client?: MqttClient;

  readonly messages$: Observable<MqttMessage> =
    this.messageSubject.asObservable();

  onModuleInit() {
    const host = process.env.MQTT_HOST;

    if (!host) {
      this.logger.warn('MQTT_HOST is not set; MQTT client is disabled.');
      return;
    }

    const port = Number(process.env.MQTT_PORT ?? 8883);
    const protocol = port === 8883 ? 'mqtts' : 'mqtt';
    const url = host.startsWith('mqtt')
      ? host
      : `${protocol}://${host}:${port}`;

    this.client = mqtt.connect(url, {
      username: process.env.MQTT_USER,
      password: process.env.MQTT_PASS,
      reconnectPeriod: 5000,
      clientId: `nestjs-aquarium-${Math.random().toString(16).slice(2)}`,
      clean: true,
    });

    this.client.on('connect', () => {
      this.logger.log(`Connected to MQTT broker at ${url}`);
      this.subscribe('aquarium/tank1/telemetry');
      this.subscribe('aquarium/tank1/state/devices');
      this.subscribe('aquarium/tank1/state/mode');
      this.subscribe('aquarium/tank1/system/online');
      this.subscribe('aquarium/tank1/system/heartbeat');
    });

    this.client.on('message', (topic, payloadBuffer) => {
      const raw = payloadBuffer.toString('utf8');
      this.messageSubject.next({
        topic,
        raw,
        payload: this.parsePayload(raw),
        receivedAt: new Date().toISOString(),
      });
    });

    this.client.on('error', (error) => {
      this.logger.error(`MQTT error: ${error.message}`);
    });
  }

  publish(topic: string, payload: unknown) {
    if (!this.client?.connected) {
      this.logger.warn(
        `MQTT publish skipped; client is not connected: ${topic}`,
      );
      return false;
    }

    this.client.publish(topic, JSON.stringify(payload), { qos: 1 });
    return true;
  }

  onModuleDestroy() {
    this.messageSubject.complete();
    this.client?.end(true);
  }

  private subscribe(topic: string) {
    this.client?.subscribe(topic, { qos: 1 }, (error) => {
      if (error) {
        this.logger.error(`Failed to subscribe ${topic}: ${error.message}`);
        return;
      }

      this.logger.log(`Subscribed to ${topic}`);
    });
  }

  private parsePayload(raw: string) {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return raw;
    }
  }
}
