import { NotFoundException } from '@nestjs/common';
import { SystemSettingsService } from './system-settings.service';
import type {
  SystemSettingsRepository,
  SystemSettings,
} from '../database/repositories/systemSettings.repository';

function buildSettings(
  overrides: Partial<SystemSettings> = {},
): SystemSettings {
  return {
    id: 'settings-1',
    maintenanceModeActive: false,
    maintenanceMessage: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function buildService(
  overrides: { getOrCreate?: jest.Mock; update?: jest.Mock } = {},
) {
  const getOrCreate =
    overrides.getOrCreate ?? jest.fn().mockResolvedValue(buildSettings());
  const update =
    overrides.update ??
    jest
      .fn()
      .mockImplementation((_id: string, values: Partial<SystemSettings>) =>
        Promise.resolve(buildSettings(values)),
      );
  const repository = {
    getOrCreate,
    update,
  } as unknown as SystemSettingsRepository;
  return {
    service: new SystemSettingsService(repository),
    getOrCreate,
    update,
  };
}

describe('SystemSettingsService.getMaintenanceStatus', () => {
  it('delegates to the self-healing getOrCreate (creates a default row the first time)', async () => {
    const { service, getOrCreate } = buildService();
    const result = await service.getMaintenanceStatus();
    expect(getOrCreate).toHaveBeenCalledTimes(1);
    expect(result.maintenanceModeActive).toBe(false);
  });
});

describe('SystemSettingsService.toggleMaintenance', () => {
  it('activates with a custom return-time message', async () => {
    const { service, update } = buildService();
    const result = await service.toggleMaintenance(true, 'Voltamos às 15h.');

    expect(update).toHaveBeenCalledWith('settings-1', {
      maintenanceModeActive: true,
      maintenanceMessage: 'Voltamos às 15h.',
    });
    expect(result.maintenanceModeActive).toBe(true);
  });

  it('activates without a message when none is given', async () => {
    const { service, update } = buildService();
    await service.toggleMaintenance(true);

    expect(update).toHaveBeenCalledWith('settings-1', {
      maintenanceModeActive: true,
      maintenanceMessage: null,
    });
  });

  it('clears the message when deactivating, even if one was passed', async () => {
    const { service, update } = buildService();
    await service.toggleMaintenance(
      false,
      'mensagem que não deveria persistir',
    );

    expect(update).toHaveBeenCalledWith('settings-1', {
      maintenanceModeActive: false,
      maintenanceMessage: null,
    });
  });

  it('rejects when the settings row somehow does not exist anymore', async () => {
    const { service } = buildService({
      update: jest.fn().mockResolvedValue(undefined),
    });
    await expect(service.toggleMaintenance(true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
