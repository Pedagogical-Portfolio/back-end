import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import type { ConfigService } from '@nestjs/config';
import { MaintenanceGuard } from './maintenance.guard';
import type { SystemSettingsService } from '../../system-settings/system-settings.service';
import type { SystemSettings } from '../../database/repositories/systemSettings.repository';

function createContext(path: string, authorization?: string): ExecutionContext {
  return {
    getHandler: () => jest.fn(),
    getClass: () => jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({
        path,
        headers: authorization ? { authorization } : {},
      }),
    }),
  } as unknown as ExecutionContext;
}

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

describe('MaintenanceGuard', () => {
  const originalEnv = process.env.MAINTENANCE_MODE;
  let reflector: Reflector;
  let jwtService: jest.Mocked<Pick<JwtService, 'verify'>>;
  let configService: jest.Mocked<Pick<ConfigService, 'getOrThrow'>>;
  let systemSettingsService: jest.Mocked<
    Pick<SystemSettingsService, 'getMaintenanceStatus'>
  >;
  let guard: MaintenanceGuard;

  beforeEach(() => {
    delete process.env.MAINTENANCE_MODE;
    reflector = new Reflector();
    jwtService = { verify: jest.fn() };
    configService = { getOrThrow: jest.fn().mockReturnValue('secret') };
    systemSettingsService = {
      getMaintenanceStatus: jest.fn().mockResolvedValue(buildSettings()),
    };
    guard = new MaintenanceGuard(
      reflector,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      systemSettingsService as unknown as SystemSettingsService,
    );
  });

  afterAll(() => {
    if (originalEnv === undefined) delete process.env.MAINTENANCE_MODE;
    else process.env.MAINTENANCE_MODE = originalEnv;
  });

  it('always allows /health, even with MAINTENANCE_MODE=true', async () => {
    process.env.MAINTENANCE_MODE = 'true';
    await expect(guard.canActivate(createContext('/health'))).resolves.toBe(
      true,
    );
    expect(systemSettingsService.getMaintenanceStatus).not.toHaveBeenCalled();
  });

  it('blocks everything, including a valid support token, when MAINTENANCE_MODE=true', async () => {
    process.env.MAINTENANCE_MODE = 'true';
    jwtService.verify.mockReturnValue({ role: 'support' });

    await expect(
      guard.canActivate(createContext('/students', 'Bearer token')),
    ).rejects.toBeInstanceOf(HttpException);
    expect(systemSettingsService.getMaintenanceStatus).not.toHaveBeenCalled();
  });

  it('allows every request when the database flag is inactive', async () => {
    systemSettingsService.getMaintenanceStatus.mockResolvedValue(
      buildSettings({ maintenanceModeActive: false }),
    );
    await expect(guard.canActivate(createContext('/students'))).resolves.toBe(
      true,
    );
  });

  it('lets a request with @SkipMaintenanceCheck through even with the flag active', async () => {
    systemSettingsService.getMaintenanceStatus.mockResolvedValue(
      buildSettings({ maintenanceModeActive: true }),
    );
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

    await expect(guard.canActivate(createContext('/auth/login'))).resolves.toBe(
      true,
    );
  });

  it('blocks a non-support user when the flag is active', async () => {
    systemSettingsService.getMaintenanceStatus.mockResolvedValue(
      buildSettings({
        maintenanceModeActive: true,
        maintenanceMessage: 'Voltamos às 15h.',
      }),
    );
    jwtService.verify.mockReturnValue({ role: 'coordinator' });

    await expect(
      guard.canActivate(createContext('/students', 'Bearer token')),
    ).rejects.toMatchObject({
      response: { code: 'MAINTENANCE_MODE', message: 'Voltamos às 15h.' },
    });
  });

  it('blocks an anonymous request (no token) when the flag is active', async () => {
    systemSettingsService.getMaintenanceStatus.mockResolvedValue(
      buildSettings({ maintenanceModeActive: true }),
    );

    await expect(
      guard.canActivate(createContext('/students')),
    ).rejects.toBeInstanceOf(HttpException);
    expect(jwtService.verify).not.toHaveBeenCalled();
  });

  it('blocks a request with an invalid/expired token when the flag is active', async () => {
    systemSettingsService.getMaintenanceStatus.mockResolvedValue(
      buildSettings({ maintenanceModeActive: true }),
    );
    jwtService.verify.mockImplementation(() => {
      throw new Error('invalid token');
    });

    await expect(
      guard.canActivate(createContext('/students', 'Bearer bad-token')),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('lets a support user through when the flag is active', async () => {
    systemSettingsService.getMaintenanceStatus.mockResolvedValue(
      buildSettings({ maintenanceModeActive: true }),
    );
    jwtService.verify.mockReturnValue({ role: 'support' });

    await expect(
      guard.canActivate(createContext('/students', 'Bearer token')),
    ).resolves.toBe(true);
  });
});
