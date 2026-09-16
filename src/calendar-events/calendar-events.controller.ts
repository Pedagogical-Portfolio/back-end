import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CalendarEventsService } from './calendar-events.service';
import { CreateCalendarEventDto } from './dto/create-calendar-event.dto';
import { UpdateCalendarEventDto } from './dto/update-calendar-event.dto';
import { ListCalendarEventsQueryDto } from './dto/list-calendar-events-query.dto';

// Visão de Professor/Coordenador/Diretor (todos têm schoolId fixo no
// token). A visão do Responsável fica em MyCalendarController — mesma
// separação já usada em MyClassroomsModule vs. o módulo do Coordenador.
@ApiTags('Calendar Events')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher', 'coordinator', 'principal')
@Controller('calendar-events')
export class CalendarEventsController {
  constructor(private readonly calendarEventsService: CalendarEventsService) {}

  @ApiOperation({
    summary: 'Lista os eventos visíveis para o usuário num intervalo de datas',
  })
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCalendarEventsQueryDto,
  ) {
    return this.calendarEventsService.findManyForStaff(
      schoolId,
      user,
      query.from,
      query.to,
    );
  }

  @ApiOperation({ summary: 'Busca um evento pelo id' })
  @Get(':id')
  findOne(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.calendarEventsService.findOneForStaff(schoolId, user, id);
  }

  @ApiOperation({
    summary:
      'Cria um evento (Coordenador/Diretor: qualquer categoria/público; Professor: só "Data importante" da própria turma)',
  })
  @Audit('CalendarEvent.create', 'CalendarEvent')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCalendarEventDto,
  ) {
    return this.calendarEventsService.create(schoolId, user, dto);
  }

  @ApiOperation({
    summary: 'Edita um evento manual (só quem criou, ou Coordenador/Diretor)',
  })
  @Audit('CalendarEvent.update', 'CalendarEvent')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCalendarEventDto,
  ) {
    return this.calendarEventsService.update(schoolId, user, id, dto);
  }

  @ApiOperation({
    summary:
      'Exclui (ou reativa) um evento manual (só quem criou, ou Coordenador/Diretor)',
  })
  @Audit('CalendarEvent.toggleStatus', 'CalendarEvent')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.calendarEventsService.toggleStatus(
      schoolId,
      user,
      id,
      dto.status,
    );
  }
}
