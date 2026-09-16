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

  // Usado tanto pelo GET do controller (Suporte vendo o estado atual)
  // quanto por MaintenanceGuard (toda requisição, enquanto a flag pode
  // estar ativa) — mesmo método, nenhuma leitura duplicada.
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
        // Mensagem só faz sentido enquanto a manutenção está ativa — some
        // sozinha ao desativar, pra não sobrar uma "previsão de retorno"
        // velha mostrando na próxima vez que alguém ativar sem preencher.
        maintenanceMessage: active ? (message ?? null) : null,
      }),
      'Configuração do sistema não encontrada',
    );
  }
}
