import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { join } from 'path';
import { AppService } from './app.service';
import { DevicesService } from './devices/devices.service';
import { TelemetryService } from './telemetry/telemetry.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly telemetryService: TelemetryService,
    private readonly devicesService: DevicesService,
  ) {}

  @Get()
  getDashboard(@Res() response) {
    return response.sendFile(join(process.cwd(), 'public', 'index.html'));
  }

  @Get('api/health')
  getHealth() {
    return this.appService.getHealth();
  }

  @Get('api/telemetry/latest')
  getLatestTelemetry() {
    return this.telemetryService.getLatest();
  }

  @Get('api/telemetry/history')
  getTelemetryHistory(@Query('from') from?: string, @Query('to') to?: string) {
    return this.telemetryService.getHistory(from, to);
  }

  @Get('api/telemetry/stats')
  getTelemetryStats(@Query('from') from?: string, @Query('to') to?: string) {
    return this.telemetryService.getStats(from, to);
  }

  @Get('api/devices/state')
  getDevicesState() {
    return this.devicesService.getState();
  }

  @Post('api/devices/pump')
  setPump(@Body() body: Record<string, unknown>) {
    return this.devicesService.setPump(Boolean(body.state));
  }

  @Post('api/devices/aerator')
  setAerator(@Body() body: Record<string, unknown>) {
    return this.devicesService.setAerator(Boolean(body.state));
  }

  @Post('api/devices/mode')
  setMode(@Body() body: Record<string, unknown>) {
    const mode =
      String(body.mode).trim().toLowerCase() === 'auto' ? 'auto' : 'manual';
    return this.devicesService.setMode(mode);
  }
}
