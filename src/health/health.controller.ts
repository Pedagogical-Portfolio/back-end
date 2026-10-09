import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { DATABASE_CONNECTION } from '../database/database.constants';
import type { DrizzleDatabase } from '../database/database.types';

// Mitiga o cold start do plano gratuito e serve os health checks do provedor.
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
  ) {}

  @ApiOperation({ summary: 'Verifica se a API está no ar' })
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }

  // Ping diário agendado: mantém o projeto do Supabase ativo (o gratuito pausa após 7 dias sem uso do banco).
  @ApiOperation({ summary: 'Verifica se a API alcança o banco' })
  @Get('db')
  async checkDatabase(): Promise<{ status: 'ok' }> {
    await this.db.execute(sql`select 1`);
    return { status: 'ok' };
  }
}
