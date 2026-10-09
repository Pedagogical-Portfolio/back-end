import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

// Mitiga o cold start do plano gratuito e serve os health checks do provedor.
@ApiTags('Health')
@Controller('health')
export class HealthController {
  @ApiOperation({ summary: 'Verifica se a API está no ar' })
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
