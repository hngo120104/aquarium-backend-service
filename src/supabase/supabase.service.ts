import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private readonly logger = new Logger(SupabaseService.name);
  private supabaseClient?: SupabaseClient;

  onModuleInit() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (
      !url ||
      !key ||
      url.includes('your-project') ||
      key.includes('your-supabase')
    ) {
      this.logger.warn(
        'Supabase is not configured. Database operations will be bypassed.',
      );
      return;
    }

    try {
      this.supabaseClient = createClient(url, key, {
        auth: {
          persistSession: false,
        },
      });
      this.logger.log('Supabase client initialized successfully.');
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Failed to initialize Supabase client: ${err.message}`);
    }
  }

  get client(): SupabaseClient | undefined {
    return this.supabaseClient;
  }

  async saveTelemetry(reading: {
    temperature: number;
    ph: number;
    distance: number;
    turbidity: number;
  }) {
    if (!this.supabaseClient) {
      this.logger.debug(
        'Bypassing saveTelemetry (Supabase client not initialized).',
      );
      return;
    }

    const { error } = await this.supabaseClient.from('telemetry').insert([
      {
        temperature: reading.temperature,
        ph: reading.ph,
        distance: reading.distance,
        turbidity: reading.turbidity,
      },
    ]);

    if (error) {
      this.logger.error(`Error saving telemetry: ${error.message}`);
    } else {
      this.logger.log('Telemetry saved to Supabase successfully.');
    }
  }

  async saveDeviceState(state: { pump: boolean; aerator: boolean }) {
    if (!this.supabaseClient) {
      this.logger.debug(
        'Bypassing saveDeviceState (Supabase client not initialized).',
      );
      return;
    }

    const { error } = await this.supabaseClient
      .from('device_state_logs')
      .insert([
        {
          pump: state.pump,
          aerator: state.aerator,
        },
      ]);

    if (error) {
      this.logger.error(`Error saving device state log: ${error.message}`);
    } else {
      this.logger.log('Device state change saved to Supabase successfully.');
    }
  }

  async getLatestTelemetry() {
    if (!this.supabaseClient) {
      return null;
    }

    const { data, error } = await this.supabaseClient
      .from('telemetry')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      this.logger.error(`Error fetching latest telemetry: ${error.message}`);
      return null;
    }

    return data;
  }
}
