import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { MyCalendarService } from './my-calendar.service';
import { ListMyCalendarEventsQueryDto } from './dto/list-my-calendar-events-query.dto';

// Só leitura (seção "Permissões" do pedido: Responsável nunca cria
// evento). Não usa @CurrentSchoolId — guardian.schoolId é nulo, o escopo
// vem do VinculoResponsavel (mesma razão de MyChildrenController).
@ApiTags('My Calendar (Guardian)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('guardian')
@Controller('my-calendar-events')
export class MyCalendarController {
  constructor(private readonly myCalendarService: MyCalendarService) {}

  @ApiOperation({
    summary: 'Lista os eventos visíveis ao responsável num intervalo de datas',
  })
  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListMyCalendarEventsQueryDto,
  ) {
    return this.myCalendarService.findManyForGuardian(
      user.userId,
      query.from,
      query.to,
    );
  }
}
