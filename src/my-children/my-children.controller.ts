import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { MyChildrenService } from './my-children.service';
import { ListChildRecordsQueryDto } from './dto/list-child-records-query.dto';
import { ListChildDailyLogsQueryDto } from './dto/list-child-daily-logs-query.dto';

// Timeline do Responsável (seção 2.1): só leitura, escopada pelos vínculos
// ativos do próprio guardião. Não usa @CurrentSchoolId (guardian.schoolId é
// nulo — o escopo vem do VinculoResponsavel).
@ApiTags('My Children (Guardian)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('guardian')
@Controller('my-children')
export class MyChildrenController {
  constructor(private readonly myChildrenService: MyChildrenService) {}

  @ApiOperation({ summary: 'Lista os filhos vinculados ao responsável' })
  @Get()
  findChildren(@CurrentUser() user: AuthenticatedUser) {
    return this.myChildrenService.listChildren(user.userId);
  }

  @ApiOperation({
    summary: 'Lista a timeline de registros pedagógicos dos filhos vinculados',
  })
  @Get('records')
  findRecords(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListChildRecordsQueryDto,
  ) {
    return this.myChildrenService.listRecords(user.userId, query.studentIds, {
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @ApiOperation({
    summary: 'Mapa de crescimento por Campo de Experiência BNCC de um filho',
  })
  @Get(':studentId/growth-map')
  buildGrowthMap(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.myChildrenService.buildGrowthMap(user.userId, studentId);
  }

  @ApiOperation({
    summary:
      'Lista o Relatório Diário (sono/alimentação/higiene/humor) de um filho num dia',
  })
  @Get(':studentId/daily-logs')
  listDailyLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Query() query: ListChildDailyLogsQueryDto,
  ) {
    return this.myChildrenService.listDailyLogs(
      user.userId,
      studentId,
      query.date,
    );
  }
}
