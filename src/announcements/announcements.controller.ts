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
import { ListQueryDto } from '../common/dto/list-query.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { AnnouncementsService } from './announcements.service';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { PreviewAnnouncementAudienceQueryDto } from './dto/preview-announcement-audience-query.dto';

@ApiTags('Announcements')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator', 'teacher')
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @ApiOperation({
    summary:
      'Publica um comunicado (Coordenador: qualquer turma ou escola toda; Professor: só a própria turma)',
  })
  @Audit('Announcement.create', 'Announcement')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAnnouncementDto,
  ) {
    return this.announcementsService.create(schoolId, user, dto);
  }

  // Declarada antes de ':id' para não ser capturada como id.
  @ApiOperation({
    summary:
      'Retira um comunicado publicado (Coordenador: qualquer um da escola; Professor: só os próprios)',
  })
  @Audit('Announcement.withdraw', 'Announcement')
  @Patch(':id/withdraw')
  withdraw(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.announcementsService.withdraw(schoolId, user, id);
  }

  @ApiOperation({
    summary:
      'Prévia de quantos responsáveis serão notificados, antes de publicar',
  })
  @Get('preview-audience')
  previewAudience(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PreviewAnnouncementAudienceQueryDto,
  ) {
    return this.announcementsService.previewAudience(
      schoolId,
      user,
      query.classroomId,
    );
  }

  @ApiOperation({ summary: 'Lista os comunicados visíveis para o usuário' })
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListQueryDto,
  ) {
    return this.announcementsService.findAllForUser(schoolId, user, query);
  }

  @ApiOperation({ summary: 'Busca um comunicado pelo id' })
  @Get(':id')
  findOne(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.announcementsService.findOneForUser(schoolId, user, id);
  }

  @ApiOperation({
    summary:
      'Painel de confirmações de leitura (só para o autor do comunicado ou Coordenador)',
  })
  @Get(':id/read-receipts')
  getReadReceipts(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.announcementsService.getReadReceiptPanel(schoolId, user, id);
  }
}
