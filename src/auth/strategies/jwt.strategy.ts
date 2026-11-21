import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRepository } from '../../database/repositories/user.repository';
import { isSessionRevoked } from '../session-validity';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from '../types/authenticated-user.type';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly userRepository: UserRepository,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  // Uma consulta por chave primária a cada requisição: é o que permite encerrar sessões já emitidas.
  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    const state = await this.userRepository.findSessionState(payload.sub);
    if (isSessionRevoked(payload.iat, state)) {
      throw new UnauthorizedException('Sessão encerrada. Entre novamente.');
    }
    return {
      userId: payload.sub,
      role: payload.role,
      schoolId: payload.schoolId,
      mustChangePassword: payload.mustChangePassword,
    };
  }
}
