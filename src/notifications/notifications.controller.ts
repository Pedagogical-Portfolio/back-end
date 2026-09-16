import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { NotificationsService } from './notifications.service';

// Sino de notificações — Professor, Diretor e Coordenador recebem eventos
// de EntregaRelatorio (Bloco 2); Coordenador também revisa/aprova entregas
// (mesmo @Roles do ReportSubmissionsController), então também é avisado.
// Não é @Audit(): ler/marcar a própria notificação não é uma "ação de
// escrita relevante" sobre dado de negócio.
@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher', 'principal', 'coordinator')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @ApiOperation({ summary: 'Lista as notificações do usuário' })
  @Get()
  findMine(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.notificationsService.findMyNotifications(
      schoolId,
      user.userId,
      query,
    );
  }

  @ApiOperation({ summary: 'Conta as notificações não lidas do usuário' })
  @Get('unread-count')
  unreadCount(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.notificationsService.countUnread(schoolId, user.userId);
  }

  @ApiOperation({ summary: 'Marca uma notificação como lida' })
  @Patch(':id/read')
  markRead(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.notificationsService.markRead(schoolId, id, user.userId);
  }
}
