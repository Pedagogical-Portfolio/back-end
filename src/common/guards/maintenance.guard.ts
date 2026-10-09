import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { SystemSettingsService } from '../../system-settings/system-settings.service';
import { SKIP_MAINTENANCE_CHECK_KEY } from '../decorators/skip-maintenance-check.decorator';
import type { AccessTokenPayload } from '../../auth/types/authenticated-user.type';

const GENERIC_MESSAGE = 'Sistema em manutenção. Voltamos em breve.';

function maintenanceException(message?: string | null): HttpException {
  return new HttpException(
    { code: 'MAINTENANCE_MODE', message: message || GENERIC_MESSAGE },
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}

@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly systemSettingsService: SystemSettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    // /health nunca é bloqueado: mantém o processo vivo no plano gratuito.
    if (request.path === '/health') return true;

    // Bloqueio incondicional, antes de qualquer leitura no banco.
    if (process.env.MAINTENANCE_MODE === 'true') {
      throw maintenanceException();
    }

    const settings = await this.systemSettingsService.getMaintenanceStatus();
    if (!settings.maintenanceModeActive) return true;

    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_MAINTENANCE_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (skip) return true;

    // Decodifica o JWT na mão: guard global roda antes do JwtAuthGuard.
    const role = this.extractRole(request);
    if (role === 'support') return true;

    throw maintenanceException(settings.maintenanceMessage);
  }

  private extractRole(request: Request): string | null {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;

    try {
      const payload = this.jwtService.verify<AccessTokenPayload>(
        header.slice('Bearer '.length),
        { secret: this.configService.getOrThrow<string>('JWT_SECRET') },
      );
      return payload.role;
    } catch {
      return null;
    }
  }
}
