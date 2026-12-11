import { apiCalls } from '../APICalls';
import type {
  AppConfig,
  CreditsStatus,
  DbStatus,
  SafeEnvSettings,
  SmtpStatus,
} from '../../utils/types';

export class ConfigService {
  private static instance: ConfigService;

  private constructor() {}

  public static getInstance(): ConfigService {
    if (!ConfigService.instance) {
      ConfigService.instance = new ConfigService();
    }
    return ConfigService.instance;
  }

  public getConfig(): Promise<AppConfig> {
    return apiCalls.get<AppConfig>('/config');
  }

  public getEnvSettings(): Promise<{ env: SafeEnvSettings }> {
    return apiCalls.get<{ env: SafeEnvSettings }>('/settings/env');
  }

  public saveEnvSettings(
    updates: Record<string, string | number | boolean>,
    clearKeys: string[] = []
  ): Promise<{ env: SafeEnvSettings; smtp: SmtpStatus; credits: CreditsStatus }> {
    return apiCalls.put('/settings/env', { updates, clearKeys });
  }

  public runDbInit(): Promise<{ ok: boolean; db: DbStatus }> {
    return apiCalls.post('/settings/db-init');
  }

  public testLlm(): Promise<{ ok: boolean; message: string; provider?: string; model?: string }> {
    return apiCalls.post('/settings/test-llm');
  }
}

export const configService = ConfigService.getInstance();
