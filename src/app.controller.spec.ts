import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DevicesService } from './devices/devices.service';
import { TelemetryService } from './telemetry/telemetry.service';

describe('AppController', () => {
  let appController: AppController;
  const telemetryService = {
    getLatest: jest.fn(),
    getHistory: jest.fn(),
    getStats: jest.fn(),
  };
  const devicesService = {
    getState: jest.fn(),
    setPump: jest.fn(),
    setAerator: jest.fn(),
    setMode: jest.fn(),
  };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: TelemetryService, useValue: telemetryService },
        { provide: DevicesService, useValue: devicesService },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('health', () => {
    it('should return health status', () => {
      expect(appController.getHealth()).toEqual(
        expect.objectContaining({
          name: 'fish-tank-backend',
          status: 'ok',
        }),
      );
    });
  });
});
