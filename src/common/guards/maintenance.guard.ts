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

// Guard global (registrado como APP_GUARD em AppModule) — roda em TODA
// requisição, antes de qualquer guard por-controller e antes de qualquer
// lógica de negócio (seção 1 do pedido: checagem central, não repetida
// tela por tela).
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

    // /health nunca é bloqueado — existe especificamente pra manter o
    // processo vivo no free tier (comentário em HealthController); fazer
    // esse endpoint falhar durante manutenção derrubaria o próprio
    // processo, o oposto do que se quer.
    if (request.path === '/health') return true;

    // MAINTENANCE_MODE (env var) — bloqueio incondicional, nem Suporte,
    // nem login, verificado antes de qualquer leitura no banco. É o
    // gatilho pros casos em que o próprio banco pode estar instável
    // (seção 1.2 do pedido).
    if (process.env.MAINTENANCE_MODE === 'true') {
      throw maintenanceException();
    }

    const settings = await this.systemSettingsService.getMaintenanceStatus();
    if (!settings.maintenanceModeActive) return true;

    // A partir daqui a flag do banco está ativa (seção 1.1) — login/
    // refresh sempre passam (@SkipMaintenanceCheck), senão o Suporte
    // fica trancado pra fora e ninguém desativa a manutenção depois.
    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_MAINTENANCE_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (skip) return true;

    // Só Suporte atravessa — decodifica o JWT na mão porque este é um
    // guard global, roda antes de qualquer guard por-controller
    // (JwtAuthGuard incluído), então request.user ainda não existe aqui.
    // Só decide "mostra a manutenção ou deixa passar": JwtAuthGuard/
    // RolesGuard continuam sendo a autoridade real de autenticação/
    // autorização de cada controller, sem nenhuma mudança neles.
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
