import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return {
      name: 'fish-tank-backend',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
