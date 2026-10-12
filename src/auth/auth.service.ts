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
import type { UpdateOwnProfileDto } from './dto/update-own-profile.dto';
import { updateAccountDetails } from '../common/utils/update-account-details.util';

// `id` repete o userId para a auditoria identificar a conta alterada.
export type CurrentProfile = AuthenticatedUser & {
  id: string;
  name: string;
  email: string;
  phone: string | null;
};

function toCurrentProfile(
  user: AuthenticatedUser,
  record: User,
): CurrentProfile {
  return {
    ...user,
    id: record.id,
    name: record.name,
    email: record.email,
    phone: record.phone,
  };
}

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

  async currentProfile(user: AuthenticatedUser): Promise<CurrentProfile> {
    const record = await this.userRepository.findById(user.userId);
    if (!record) throw new UnauthorizedException('Usuário não encontrado');
    return toCurrentProfile(user, record);
  }

  async updateOwnProfile(
    user: AuthenticatedUser,
    dto: UpdateOwnProfileDto,
  ): Promise<CurrentProfile> {
    const updated = await updateAccountDetails(
      this.userRepository,
      user.userId,
      {
        name: dto.name,
        phone: dto.phone,
      },
    );
    return toCurrentProfile(user, updated);
  }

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

  async changePassword(
    currentUser: AuthenticatedUser,
    dto: ChangePasswordDto,
  ): Promise<TokenPair> {
    // Lido do banco: o mustChangePassword do JWT pode estar desatualizado.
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
    // Com mustChangePassword, a senha atual não é exigida: o login com a temporária já a provou.

    const passwordHash = await hash(dto.newPassword, PASSWORD_SALT_ROUNDS);
    const updated = await this.userRepository.update(user.id, {
      passwordHash,
      mustChangePassword: false,
    });
    if (!updated) {
      throw new UnauthorizedException('Usuário inválido');
    }

    // Reemite os tokens para o access token não seguir com mustChangePassword: true.
    return this.issueTokens(updated);
  }
}
