import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Subscription } from 'rxjs';
import { Telegraf } from 'telegraf';
import { DevicesService } from '../devices/devices.service';
import { TelemetryReading } from '../telemetry/telemetry-reading';
import { TelemetryService } from '../telemetry/telemetry.service';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private readonly alertChatIds = new Set<number>();
  private bot?: Telegraf;
  private telemetrySubscription?: Subscription;
  private lastAlertTime = 0;

  constructor(
    private readonly devicesService: DevicesService,
    private readonly telemetryService: TelemetryService,
  ) {}

  onModuleInit() {
    const token = process.env.TELEGRAM_BOT_TOKEN;

    if (!token) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN is not set; Telegram bot is disabled.',
      );
      return;
    }

    this.addConfiguredChatIds();
    this.bot = new Telegraf(token);
    this.registerCommands(this.bot);
    this.telemetrySubscription = this.telemetryService.updates$.subscribe(
      (reading) => {
        void this.sendAlertIfNeeded(reading);
      },
    );

    void this.bot.launch().then(() => {
      this.logger.log('Telegram bot started.');
    });
  }

  onModuleDestroy() {
    this.telemetrySubscription?.unsubscribe();
    this.bot?.stop();
  }

  private registerCommands(bot: Telegraf) {
    bot.start((ctx) => {
      this.rememberChat(ctx.chat?.id);
      return ctx.reply('Aquarium bot is ready. Try /status or /telemetry.');
    });

    bot.command('status', (ctx) => {
      this.rememberChat(ctx.chat?.id);
      const state = this.devicesService.getState();
      const latest = this.telemetryService.getLatest();
      return ctx.reply(
        [
          `Pump: ${state.pump ? 'ON' : 'OFF'}`,
          `Aerator: ${state.aerator ? 'ON' : 'OFF'}`,
          latest ? this.formatTelemetry(latest) : 'Telemetry: no data yet',
        ].join('\n'),
      );
    });

    bot.command('telemetry', (ctx) => {
      this.rememberChat(ctx.chat?.id);
      const latest = this.telemetryService.getLatest();
      return ctx.reply(
        latest ? this.formatTelemetry(latest) : 'No telemetry yet.',
      );
    });

    bot.command('pump_on', (ctx) => {
      this.rememberChat(ctx.chat?.id);
      const result = this.devicesService.setPump(true);
      return ctx.reply(
        `Pump ON command ${result.published ? 'sent' : 'queued locally only'}.`,
      );
    });

    bot.command('pump_off', (ctx) => {
      this.rememberChat(ctx.chat?.id);
      const result = this.devicesService.setPump(false);
      return ctx.reply(
        `Pump OFF command ${result.published ? 'sent' : 'queued locally only'}.`,
      );
    });

    bot.command('aerator_on', (ctx) => {
      this.rememberChat(ctx.chat?.id);
      const result = this.devicesService.setAerator(false);
      return ctx.reply(
        `Aerator ON command ${result.published ? 'sent' : 'queued locally only'}.`,
      );
    });

    bot.command('aerator_off', (ctx) => {
      this.rememberChat(ctx.chat?.id);
      const result = this.devicesService.setAerator(true);
      return ctx.reply(
        `Aerator OFF command ${result.published ? 'sent' : 'queued locally only'}.`,
      );
    });
  }

  private async sendAlertIfNeeded(reading: TelemetryReading) {
    if (!this.bot || this.alertChatIds.size === 0) {
      return;
    }

    const alerts = this.getAlerts(reading);
    if (alerts.length === 0) {
      return;
    }

    const now = Date.now();
    const cooldownMinutes = Number(process.env.ALERT_COOLDOWN_MINUTES ?? 30);
    const cooldownMs = cooldownMinutes * 60 * 1000;

    if (now - this.lastAlertTime < cooldownMs) {
      return;
    }

    const message = [
      'Aquarium alert',
      ...alerts,
      this.formatTelemetry(reading),
    ].join('\n');

    for (const chatId of this.alertChatIds) {
      await this.bot.telegram.sendMessage(chatId, message);
    }

    this.lastAlertTime = now;
  }

  private getAlerts(reading: TelemetryReading) {
    const minTemperature = Number(process.env.ALERT_TEMPERATURE_MIN ?? 22);
    const maxTemperature = Number(process.env.ALERT_TEMPERATURE_MAX ?? 30);
    const minPh = Number(process.env.ALERT_PH_MIN ?? 6.5);
    const maxPh = Number(process.env.ALERT_PH_MAX ?? 8);
    const minDistance = Number(process.env.ALERT_DISTANCE_MIN ?? 5);
    const maxTurbidity = Number(process.env.ALERT_TURBIDITY_MAX ?? 100);
    const alerts: string[] = [];

    if (
      reading.temperature < minTemperature ||
      reading.temperature > maxTemperature
    ) {
      alerts.push(`Temperature out of range: ${reading.temperature}`);
    }

    if (reading.ph < minPh || reading.ph > maxPh) {
      alerts.push(`pH out of range: ${reading.ph}`);
    }

    if (reading.distance < minDistance) {
      alerts.push(`Water level distance is too low: ${reading.distance}`);
    }

    if (reading.turbidity > maxTurbidity) {
      alerts.push(`Turbidity is too high: ${reading.turbidity}`);
    }

    return alerts;
  }

  private formatTelemetry(reading: TelemetryReading) {
    return [
      `Telemetry at ${reading.timestamp}`,
      `Temperature: ${reading.temperature}`,
      `pH: ${reading.ph}`,
      `Distance: ${reading.distance}`,
      `Turbidity: ${reading.turbidity}`,
    ].join('\n');
  }

  private addConfiguredChatIds() {
    const ids = process.env.TELEGRAM_CHAT_ID?.split(',') ?? [];
    for (const id of ids) {
      const chatId = Number(id.trim());
      if (!Number.isNaN(chatId)) {
        this.alertChatIds.add(chatId);
      }
    }
  }

  private rememberChat(chatId?: number) {
    if (chatId !== undefined) {
      this.alertChatIds.add(chatId);
    }
  }
}
