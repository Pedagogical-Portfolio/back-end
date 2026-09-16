import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RolesGuard } from './guards/roles.guard';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '30m' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, RolesGuard],
  // JwtModule exportado além de AuthService/RolesGuard — MaintenanceGuard
  // (guard global em AppModule) precisa de JwtService pra decodificar o
  // token na mão, já que roda antes de qualquer guard por-controller
  // (JwtAuthGuard incluído) e por isso não pode depender de request.user
  // já populado.
  exports: [AuthService, RolesGuard, JwtModule],
})
export class AuthModule {}
