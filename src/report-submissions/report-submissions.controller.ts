import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  ReportSubmissionsService,
  MAX_REPORT_FILE_SIZE_BYTES,
} from './report-submissions.service';
import { ListReportSubmissionsQueryDto } from './dto/list-report-submissions-query.dto';
import { ReturnReportSubmissionDto } from './dto/return-report-submission.dto';
import { UploadReportSubmissionFileDto } from './dto/upload-report-submission-file.dto';

// Visão do Diretor/Coordenador/Pedagogo (todas as entregas da escola —
// Pedagogo tem o mesmo escopo de leitura+aprovação aqui, mas nunca cria/
// edita/fecha ciclo, ver ReportCyclesController). A visão do Professor (só
// as próprias) fica em MyReportSubmissionsController — mesma separação já
// usada em MyClassroomsModule vs. o módulo do Coordenador.
@ApiTags('Report Submissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('principal', 'coordinator', 'pedagogue')
@Controller('report-submissions')
export class ReportSubmissionsController {
  constructor(
    private readonly reportSubmissionsService: ReportSubmissionsService,
  ) {}

  @ApiOperation({
    summary: 'Estatísticas de entrega de um ciclo de relatórios',
  })
  @Get('stats')
  getStats(
    @CurrentSchoolId() schoolId: string,
    @Query('reportCycleId') reportCycleId?: string,
  ) {
    return this.reportSubmissionsService.getStats(schoolId, reportCycleId);
  }

  @ApiOperation({ summary: 'Lista as entregas de relatório da escola' })
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ListReportSubmissionsQueryDto,
  ) {
    return this.reportSubmissionsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Faz o download do arquivo de uma entrega' })
  @Get(':id/file')
  async getFile(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const { buffer, fileName } =
      await this.reportSubmissionsService.getFileForUser(schoolId, id, user);
    return new StreamableFile(buffer, {
      disposition: `attachment; filename="${encodeURIComponent(fileName)}"`,
    });
  }

  @ApiOperation({ summary: 'Aprova uma entrega de relatório' })
  @Audit('ReportSubmission.approve', 'ReportSubmission')
  @Patch(':id/approve')
  approve(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.reportSubmissionsService.approve(schoolId, id, user.userId);
  }

  @ApiOperation({
    summary: 'Devolve uma entrega de relatório com motivo obrigatório',
  })
  @Audit('ReportSubmission.return', 'ReportSubmission')
  @Patch(':id/return')
  returnSubmission(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReturnReportSubmissionDto,
  ) {
    return this.reportSubmissionsService.returnSubmission(
      schoolId,
      id,
      user.userId,
      dto.reason,
    );
  }
}

// Visão do Professor: só as próprias entregas, e é o único que pode
// enviar o arquivo — endpoint separado porque o papel permitido é outro
// (teacher, não principal/coordinator) e a rota de upload não deve nem
// aparecer no Swagger do console institucional.
@ApiTags('My Report Submissions (Teacher)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher')
@Controller('my-report-submissions')
export class MyReportSubmissionsController {
  constructor(
    private readonly reportSubmissionsService: ReportSubmissionsService,
  ) {}

  @ApiOperation({ summary: 'Lista as próprias entregas de relatório' })
  @Get()
  findMine(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListReportSubmissionsQueryDto,
  ) {
    return this.reportSubmissionsService.findMine(schoolId, user.userId, query);
  }

  @ApiOperation({ summary: 'Faz o download do arquivo de uma entrega própria' })
  @Get(':id/file')
  async getFile(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const { buffer, fileName } =
      await this.reportSubmissionsService.getFileForUser(schoolId, id, user);
    return new StreamableFile(buffer, {
      disposition: `attachment; filename="${encodeURIComponent(fileName)}"`,
    });
  }

  @ApiOperation({ summary: 'Envia o arquivo de uma entrega de relatório' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        teacherNotes: { type: 'string', maxLength: 1000 },
      },
    },
  })
  @Audit('ReportSubmission.upload', 'ReportSubmission')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_REPORT_FILE_SIZE_BYTES },
    }),
  )
  @Post(':id/file')
  async uploadFile(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UploadReportSubmissionFileDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Envie um arquivo.');
    }
    return this.reportSubmissionsService.uploadFile(
      schoolId,
      user.userId,
      id,
      {
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      },
      dto.teacherNotes,
    );
  }
}
