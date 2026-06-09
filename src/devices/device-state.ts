export interface DeviceState {
  pump: boolean;
  aerator: boolean;
  mode: 'auto' | 'manual';
  online: boolean;
  lastHeartbeat: string | null;
  updatedAt: string | null;
  pumpUptime: number;
  aeratorUptime: number;
  systemUptime: number;
}
