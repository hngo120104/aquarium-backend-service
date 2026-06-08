import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { filter, Subject, Subscription } from 'rxjs';
import { AppGateway } from '../app.gateway';
import { MqttService } from '../mqtt/mqtt.service';
import { SupabaseService } from '../supabase/supabase.service';
import { TelemetryReading } from './telemetry-reading';

const TELEMETRY_TOPIC = 'aquarium/tank1/telemetry';
const HISTORY_LIMIT = 1000;

@Injectable()
export class TelemetryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelemetryService.name);
  private readonly readings: TelemetryReading[] = [];
  private readonly updateSubject = new Subject<TelemetryReading>();
  private subscription?: Subscription;

  readonly updates$ = this.updateSubject.asObservable();

  constructor(
    private readonly mqttService: MqttService,
    private readonly appGateway: AppGateway,
    private readonly supabaseService: SupabaseService,
  ) {}

  async onModuleInit() {
    // Warm cache with latest telemetry reading from database
    try {
      const latestDb = await this.supabaseService.getLatestTelemetry();
      if (latestDb) {
        this.readings.push({
          timestamp: latestDb.created_at || new Date().toISOString(),
          temperature: latestDb.temperature,
          ph: latestDb.ph,
          distance: latestDb.distance,
          turbidity: latestDb.turbidity,
        });
        this.logger.log('Warmed telemetry cache from database.');
      }
    } catch (err) {
      const error = err as Error;
      this.logger.error(`Failed to warm telemetry cache: ${error.message}`);
    }

    this.subscription = this.mqttService.messages$
      .pipe(filter((message) => message.topic === TELEMETRY_TOPIC))
      .subscribe((message) => this.handleTelemetry(message.payload));
  }

  getLatest() {
    return this.readings.at(-1) ?? null;
  }

  getHistory(from?: string, to?: string) {
    const fromTime = from ? new Date(from).getTime() : undefined;
    const toTime = to ? new Date(to).getTime() : undefined;

    return this.readings.filter((reading) => {
      const timestamp = new Date(reading.timestamp).getTime();
      return (
        (fromTime === undefined || timestamp >= fromTime) &&
        (toTime === undefined || timestamp <= toTime)
      );
    });
  }

  getStats(from?: string, to?: string) {
    const history = this.getHistory(from, to);
    return {
      count: history.length,
      temperature: this.summarize(history.map((item) => item.temperature)),
      ph: this.summarize(history.map((item) => item.ph)),
      distance: this.summarize(history.map((item) => item.distance)),
      turbidity: this.summarize(history.map((item) => item.turbidity)),
    };
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
    this.updateSubject.complete();
  }

  private handleTelemetry(payload: unknown) {
    const reading = this.toTelemetryReading(payload);

    if (!reading) {
      this.logger.warn('Ignored invalid telemetry payload.');
      return;
    }

    this.readings.push(reading);
    if (this.readings.length > HISTORY_LIMIT) {
      this.readings.shift();
    }

    this.updateSubject.next(reading);
    this.appGateway.emitTelemetryUpdate(reading);

    // Persist to Supabase asynchronously
    void this.supabaseService.saveTelemetry(reading);
  }

  private toTelemetryReading(payload: unknown): TelemetryReading | null {
    if (!payload || typeof payload !== 'object') {
      return null;
    }

    const data = payload as Record<string, unknown>;
    const temperature = Number(data.temperature);
    const ph = Number(data.ph);
    const distance = Number(data.distance);
    const turbidity = Number(data.turbidity);

    if (
      [temperature, ph, distance, turbidity].some((value) =>
        Number.isNaN(value),
      )
    ) {
      return null;
    }

    return {
      timestamp:
        typeof data.timestamp === 'string'
          ? data.timestamp
          : new Date().toISOString(),
      temperature,
      ph,
      distance,
      turbidity,
    };
  }

  private summarize(values: number[]) {
    if (values.length === 0) {
      return null;
    }

    const sum = values.reduce((total, value) => total + value, 0);
    return {
      min: Math.min(...values),
      max: Math.max(...values),
      avg: Number((sum / values.length).toFixed(2)),
    };
  }
}
