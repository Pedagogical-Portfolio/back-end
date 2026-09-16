import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService, type TokenPair } from './auth.service';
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

  // Proteção básica contra força bruta (seção 9.4): limite mais estrito
  // que o default global do ThrottlerModule, específico deste endpoint.
  // Sem isto, o modo de manutenção (flag no banco) trancaria o Suporte
  // pra fora — sem conseguir logar, ninguém consegue desativá-lo depois.
  // Não pula o bloqueio incondicional de MAINTENANCE_MODE (env var).
  @ApiOperation({ summary: 'Autentica com e-mail e senha' })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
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
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  // Todo papel autenticado troca a própria senha aqui — primeiro acesso
  // com senha temporária (mustChangePassword) e troca voluntária a
  // qualquer momento, sem @Roles(): igual a /auth/me, aberto a qualquer
  // papel. Mesmo limite de tentativas do login: errar a senha atual
  // repetidas vezes é a mesma classe de força bruta.
  @ApiOperation({ summary: 'Troca a senha do usuário autenticado' })
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Patch('change-password')
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<TokenPair> {
    return this.authService.changePassword(user, dto);
  }
}
