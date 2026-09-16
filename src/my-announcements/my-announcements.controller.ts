import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { MyAnnouncementsService } from './my-announcements.service';

@ApiTags('My Announcements (Guardian)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('guardian')
@Controller('my-announcements')
export class MyAnnouncementsController {
  constructor(
    private readonly myAnnouncementsService: MyAnnouncementsService,
  ) {}

  @ApiOperation({ summary: 'Lista os comunicados visíveis para o responsável' })
  @Get()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.myAnnouncementsService.findAll(user.userId, query);
  }

  @ApiOperation({ summary: 'Conta comunicados com confirmação pendente' })
  @Get('pending-count')
  countPending(@CurrentUser() user: AuthenticatedUser) {
    return this.myAnnouncementsService.countPending(user.userId);
  }

  @ApiOperation({ summary: 'Busca um comunicado pelo id' })
  @Get(':id')
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.myAnnouncementsService.findOne(user.userId, id);
  }

  @ApiOperation({ summary: 'Confirma a leitura de um comunicado' })
  @Audit('ReadReceipt.confirm', 'ReadReceipt')
  @Post(':id/read-receipt')
  confirm(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.myAnnouncementsService.confirmReadReceipt(user.userId, id);
  }
}
