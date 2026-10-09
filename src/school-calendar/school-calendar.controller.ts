import {
  BadRequestException,
  Body,
  Controller,
  Get,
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
  SchoolCalendarImportService,
  MAX_IMPORT_FILE_SIZE_BYTES,
} from './school-calendar-import.service';
import { ConfirmSchoolCalendarImportDto } from './dto/confirm-school-calendar-import.dto';
import {
  NationalHolidaysQueryDto,
  ImportTemplateQueryDto,
} from './dto/calendar-year.dto';

// Só Coordenador importa/edita o calendário letivo da escola (decisão
// confirmada do pedido de Calendário) — nem Diretor, nem Pedagogo.
@ApiTags('School Calendar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('school-calendar')
export class SchoolCalendarController {
  constructor(
    private readonly schoolCalendarImportService: SchoolCalendarImportService,
  ) {}

  @ApiOperation({
    summary:
      'Baixa o modelo de planilha de feriados e recessos, já com os feriados nacionais do ano',
  })
  @Get('import-template')
  async downloadTemplate(@Query() query: ImportTemplateQueryDto) {
    const buffer = await this.schoolCalendarImportService.buildTemplate(
      query.year ?? new Date().getFullYear(),
    );
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="modelo-feriados-recessos.xlsx"',
    });
  }

  @ApiOperation({
    summary:
      'Lê e valida a planilha de feriados/recessos sem gravar nada — separa o que já está cadastrado',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES },
    }),
  )
  @Post('import/preview')
  async previewImport(
    @CurrentSchoolId() schoolId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Envie a planilha.');
    }
    return this.schoolCalendarImportService.previewImport(schoolId, {
      buffer: file.buffer,
      mimeType: file.mimetype,
    });
  }

  @ApiOperation({
    summary:
      'Confirma a importação: mescla os feriados/recessos revisados ao Calendário, ignorando os já cadastrados',
  })
  @Audit('SchoolCalendar.import', 'CalendarEvent')
  @Post('import/confirm')
  confirmImport(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConfirmSchoolCalendarImportDto,
  ) {
    return this.schoolCalendarImportService.confirmImport(
      schoolId,
      user.userId,
      dto,
    );
  }

  // Não grava nada: devolve a lista fixa do ano já separada entre novos e
  // já cadastrados, no mesmo formato da prévia da planilha. A gravação passa
  // pelo mesmo POST import/confirm (uma confirmação só, com revisão antes).
  @ApiOperation({
    summary:
      'Lista os feriados nacionais/pontos facultativos do ano para revisão, separando os já cadastrados',
  })
  @Get('national-holidays')
  previewNationalHolidays(
    @CurrentSchoolId() schoolId: string,
    @Query() query: NationalHolidaysQueryDto,
  ) {
    return this.schoolCalendarImportService.previewNationalHolidays(
      schoolId,
      query.year,
    );
  }
}
