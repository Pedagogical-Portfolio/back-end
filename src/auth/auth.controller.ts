import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ThrottleByAccount } from '../common/throttling/account-throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthService,
  type CurrentProfile,
  type TokenPair,
} from './auth.service';
import { UpdateOwnProfileDto } from './dto/update-own-profile.dto';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { SkipMaintenanceCheck } from '../common/decorators/skip-maintenance-check.decorator';
import type { AuthenticatedUser } from './types/authenticated-user.type';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Passa pela flag de manutenção do banco, senão o Suporte não conseguiria desativá-la.
  @ApiOperation({ summary: 'Autentica com e-mail e senha' })
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ThrottleByAccount()
  @SkipMaintenanceCheck()
  @Post('login')
  login(@Body() dto: LoginDto): Promise<TokenPair> {
    return this.authService.login(dto.email, dto.password);
  }

  @ApiOperation({ summary: 'Renova o par de tokens a partir do refresh token' })
  @SkipMaintenanceCheck()
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto): Promise<TokenPair> {
    return this.authService.refresh(dto.refreshToken);
  }

  @ApiOperation({ summary: 'Retorna o usuário autenticado atual' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): Promise<CurrentProfile> {
    return this.authService.currentProfile(user);
  }

  // Equipe edita o próprio nome e telefone; o Responsável tem a própria tela de perfil.
  @ApiOperation({ summary: 'Altera o nome e o telefone do próprio usuário' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('teacher', 'coordinator', 'principal', 'pedagogue', 'support')
  @Audit('User.updateOwnProfile', 'User')
  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOwnProfileDto,
  ): Promise<CurrentProfile> {
    return this.authService.updateOwnProfile(user, dto);
  }

  @ApiOperation({ summary: 'Troca a senha do usuário autenticado' })
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Patch('change-password')
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<TokenPair> {
    return this.authService.changePassword(user, dto);
  }
}
