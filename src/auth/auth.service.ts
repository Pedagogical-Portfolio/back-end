import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import { PASSWORD_SALT_ROUNDS } from '../common/utils/invite-token.util';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from './types/authenticated-user.type';
import type { ChangePasswordDto } from './dto/change-password.dto';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(email: string, password: string): Promise<TokenPair> {
    const user = await this.userRepository.findByEmail(email);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordValid = await compare(password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    return this.issueTokens(user);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
        refreshToken,
        {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        },
      );
    } catch {
      throw new UnauthorizedException('Refresh token inválido ou expirado');
    }

    const user = await this.userRepository.findById(payload.sub);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Usuário inválido');
    }

    return this.issueTokens(user);
  }

  // Public so InvitesService can log a user in immediately after they
  // accept an invite, without duplicating token-issuing logic.
  async issueTokens(user: User): Promise<TokenPair> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      schoolId: user.schoolId,
      mustChangePassword: user.mustChangePassword,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(payload, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: '7d',
      }),
    ]);

    return { accessToken, refreshToken };
  }

  // Único endpoint de troca de senha pra qualquer papel — primeiro acesso
  // (senha temporária) e troca voluntária (já autenticado normalmente)
  // convergem aqui, cada um com sua própria regra de "senha atual".
  async changePassword(
    currentUser: AuthenticatedUser,
    dto: ChangePasswordDto,
  ): Promise<TokenPair> {
    // Busca fresca do banco, nunca confia no mustChangePassword do JWT em
    // mãos pra essa decisão — o token pode ser de antes de uma troca
    // anterior nesta mesma sessão (mesma disciplina que refresh() já usa).
    const user = await this.userRepository.findById(currentUser.userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Usuário inválido');
    }

    if (!user.mustChangePassword) {
      if (!dto.currentPassword) {
        throw new BadRequestException('Informe a senha atual.');
      }
      const currentPasswordValid = await compare(
        dto.currentPassword,
        user.passwordHash,
      );
      if (!currentPasswordValid) {
        throw new UnauthorizedException('Senha atual incorreta.');
      }
    }
    // Se mustChangePassword for true, a senha atual não é pedida — o
    // login que acabou de acontecer com a senha temporária já é a prova.

    const passwordHash = await hash(dto.newPassword, PASSWORD_SALT_ROUNDS);
    const updated = await this.userRepository.update(user.id, {
      passwordHash,
      mustChangePassword: false,
    });
    if (!updated) {
      throw new UnauthorizedException('Usuário inválido');
    }

    // Reemite os tokens com mustChangePassword: false já embutido — sem
    // isso, o access token em mãos continuaria dizendo "true" por até 30
    // min mesmo após a troca, e o frontend jogaria a pessoa de volta pra
    // tela de trocar senha.
    return this.issueTokens(updated);
  }
}
