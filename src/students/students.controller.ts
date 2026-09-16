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
import { Audit } from '../common/decorators/audit.decorator';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { StudentsService } from './students.service';
import {
  StudentImportService,
  MAX_IMPORT_FILE_SIZE_BYTES,
} from './student-import.service';
import { ConfirmImportDto } from './dto/confirm-import.dto';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';

// Only Coordenador manages Alunos (seção 2.1) — Professor's read access to
// students in their own classes is a different, join-based query and is
// left for when Classroom/Enrollment endpoints exist.
@ApiTags('Students')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('students')
export class StudentsController {
  constructor(
    private readonly studentsService: StudentsService,
    private readonly studentImportService: StudentImportService,
  ) {}

  // Antes das rotas dinâmicas (':id'), senão 'import'/'import-template'
  // seriam capturados como um id de aluno.
  @ApiOperation({ summary: 'Baixa o modelo de planilha de importação' })
  @Get('import-template')
  async downloadTemplate() {
    const buffer = await this.studentImportService.buildTemplate();
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="modelo-importacao-alunos.xlsx"',
    });
  }

  @ApiOperation({
    summary:
      'Lê e valida uma planilha (colunas: Nome, Matrícula) sem gravar nada — usado para pré-visualização antes da importação',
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
    return this.studentImportService.previewImport(schoolId, {
      buffer: file.buffer,
      mimeType: file.mimetype,
    });
  }

  @ApiOperation({
    summary:
      'Confirma a importação: grava a turma (se nova), os alunos e as matrículas já revisados na pré-visualização',
  })
  @Audit('Student.import', 'Student')
  @Post('import/confirm')
  async confirmImport(
    @CurrentSchoolId() schoolId: string,
    @Body() dto: ConfirmImportDto,
  ) {
    return this.studentImportService.confirmImport(schoolId, dto);
  }

  @ApiOperation({ summary: 'Cadastra um aluno na escola' })
  @Audit('Student.create', 'Student')
  @Post()
  create(@CurrentSchoolId() schoolId: string, @Body() dto: CreateStudentDto) {
    return this.studentsService.create(schoolId, dto);
  }

  @ApiOperation({ summary: 'Lista os alunos da escola' })
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.studentsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Busca um aluno pelo id' })
  @Get(':id')
  findOne(@CurrentSchoolId() schoolId: string, @Param('id') id: string) {
    return this.studentsService.findOne(schoolId, id);
  }

  @ApiOperation({ summary: 'Atualiza os dados de um aluno' })
  @Audit('Student.update', 'Student')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: UpdateStudentDto,
  ) {
    return this.studentsService.update(schoolId, id, dto);
  }

  @ApiOperation({ summary: 'Ativa ou inativa um aluno (soft delete)' })
  @Audit('Student.toggleStatus', 'Student')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.studentsService.toggleStatus(schoolId, id, dto.status);
  }
}
