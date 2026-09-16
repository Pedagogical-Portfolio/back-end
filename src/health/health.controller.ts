import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

// Endpoint de health-check desde o dia 1 (seção 7.2/7.3) — mitiga o cold
// start do free tier de hospedagem e é pré-requisito de praticamente todo
// provedor para health-checks automáticos.
@ApiTags('Health')
@Controller('health')
export class HealthController {
  @ApiOperation({ summary: 'Verifica se a API está no ar' })
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
