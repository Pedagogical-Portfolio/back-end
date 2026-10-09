import { Injectable } from '@nestjs/common';
import {
  SystemSettingsRepository,
  type SystemSettings,
} from '../database/repositories/systemSettings.repository';
import { assertFound } from '../common/utils/assert-found.util';

@Injectable()
export class SystemSettingsService {
  constructor(
    private readonly systemSettingsRepository: SystemSettingsRepository,
  ) {}

  getMaintenanceStatus(): Promise<SystemSettings> {
    return this.systemSettingsRepository.getOrCreate();
  }

  async toggleMaintenance(
    active: boolean,
    message?: string,
  ): Promise<SystemSettings> {
    const current = await this.systemSettingsRepository.getOrCreate();
    return assertFound(
      await this.systemSettingsRepository.update(current.id, {
        maintenanceModeActive: active,
        // Some ao desativar, para não sobrar previsão de retorno velha.
        maintenanceMessage: active ? (message ?? null) : null,
      }),
      'Configuração do sistema não encontrada',
    );
  }
}
