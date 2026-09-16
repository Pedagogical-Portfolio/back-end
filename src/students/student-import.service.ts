import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Workbook } from 'exceljs';
import { StudentRepository } from '../database/repositories/student.repository';
import { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { TransactionManager } from '../database/transaction-manager';
import { assertAcceptedMimeType } from '../common/utils/assert-accepted-mime-type.util';
import { assertFound } from '../common/utils/assert-found.util';
import { ConfirmImportDto } from './dto/confirm-import.dto';

// Erro de linha no formato do contrato de erro do projeto
// (`details: [{ field, issue }]`) — em vez de um canal paralelo que o
// exception filter global descartaria. `field` carrega a linha COMO A
// PESSOA VÊ no Excel (1-based, contando o cabeçalho).
export interface ImportRowError {
  field: string;
  issue: string;
}

function rowError(row: number, issue: string): ImportRowError {
  return { field: `Linha ${row}`, issue };
}

export interface ImportStudentRow {
  name: string;
  registrationNumber: string;
}

export interface StudentImportPreview {
  totalRows: number;
  validRows: ImportStudentRow[];
  rowErrors: ImportRowError[];
}

export interface StudentImportConfirmResult {
  imported: number;
  enrolled: number;
  classroomId: string | null;
}

// Turmas de educação infantil têm 15-30 alunos, mas uma secretaria pode
// importar várias de uma vez. O teto protege contra um arquivo absurdo
// derrubar o processo, com folga larga para uso real.
const MAX_ROWS = 1000;
export const MAX_IMPORT_FILE_SIZE_BYTES = 2 * 1024 * 1024;

const ACCEPTED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

// Uma célula que começa com =, +, - ou @ é interpretada como fórmula ao
// reabrir o arquivo noutro Excel (CSV/formula injection). O dado é nome de
// criança, nunca fórmula — neutraliza-se o prefixo antes de gravar.
function sanitizeCell(value: string): string {
  const trimmed = value.trim();
  return /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'object' &&
    'text' in (value as Record<string, unknown>)
  ) {
    return String((value as { text: unknown }).text ?? '');
  }
  if (
    typeof value === 'object' &&
    'result' in (value as Record<string, unknown>)
  ) {
    return String((value as { result: unknown }).result ?? '');
  }
  return String(value);
}

@Injectable()
export class StudentImportService {
  constructor(
    private readonly studentRepository: StudentRepository,
    private readonly educationNetworkRepository: EducationNetworkRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly academicYearRepository: AcademicYearRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly transactionManager: TransactionManager,
  ) {}

  // Modelo em branco no formato aceito — reduz erro de preenchimento muito
  // mais que qualquer texto de ajuda.
  async buildTemplate(): Promise<Buffer> {
    const workbook = new Workbook();
    const sheet = workbook.addWorksheet('Alunos');
    sheet.columns = [
      { header: 'Nome', key: 'name', width: 40 },
      { header: 'Matrícula', key: 'registrationNumber', width: 20 },
    ];
    sheet.getRow(1).font = { bold: true };
    sheet.addRow(['Maria Silva dos Santos', '2026001']);
    sheet.addRow(['João Pedro Oliveira', '2026002']);
    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  // Lê e valida a planilha sem gravar nada — a pessoa revisa o resultado
  // (quantos alunos foram identificados, quais linhas têm problema) antes
  // de decidir se confirma. Diferente do fluxo antigo, uma linha ruim não
  // derruba as demais: ela vira mais um item em rowErrors.
  async previewImport(
    schoolId: string,
    file: { buffer: Buffer; mimeType: string },
  ): Promise<StudentImportPreview> {
    assertAcceptedMimeType(
      file,
      ACCEPTED_MIME_TYPES,
      'Envie uma planilha do Excel (.xlsx). Baixe o modelo para não errar o formato.',
    );

    const network =
      await this.educationNetworkRepository.findBySchoolId(schoolId);
    if (!network) {
      throw new BadRequestException('Rede de ensino não encontrada');
    }

    const { totalRows, rows, rowErrors } = await this.parseRows(file.buffer);

    const taken = await this.findTakenRegistrations(network.id, rows);
    const validRows: ImportStudentRow[] = [];
    for (const row of rows) {
      if (taken.has(row.registrationNumber)) {
        rowErrors.push(
          rowError(
            row.rowNumber,
            `Matrícula ${row.registrationNumber} já cadastrada na rede.`,
          ),
        );
        continue;
      }
      validRows.push({
        name: row.name,
        registrationNumber: row.registrationNumber,
      });
    }

    return { totalRows, validRows, rowErrors };
  }

  // Só aqui algo é de fato gravado — turma (se nova) + alunos + matrículas,
  // tudo numa transação só. `dto.students` é a lista que a pessoa já
  // revisou na pré-visualização, não um novo upload; a duplicidade é
  // reconferida aqui como rede de segurança contra o banco ter mudado
  // desde a pré-visualização (ex.: outra importação concorrente).
  async confirmImport(
    schoolId: string,
    dto: ConfirmImportDto,
  ): Promise<StudentImportConfirmResult> {
    if (dto.classroomId && dto.newClassroom) {
      throw new BadRequestException(
        'Escolha uma turma existente ou informe uma nova turma, não os dois.',
      );
    }

    const network =
      await this.educationNetworkRepository.findBySchoolId(schoolId);
    if (!network) {
      throw new BadRequestException('Rede de ensino não encontrada');
    }

    return this.transactionManager.run(async (tx) => {
      const studentRepository = this.studentRepository.withTransaction(tx);
      const enrollmentRepository =
        this.enrollmentRepository.withTransaction(tx);
      const classroomRepository = this.classroomRepository.withTransaction(tx);
      const academicYearRepository =
        this.academicYearRepository.withTransaction(tx);

      let classroomId: string | null = null;
      if (dto.newClassroom) {
        const academicYear = assertFound(
          await academicYearRepository.findByIdInSchool(
            schoolId,
            dto.newClassroom.academicYearId,
          ),
          'Ciclo letivo não encontrado',
        );
        const classroom = await classroomRepository.createInSchool(schoolId, {
          name: dto.newClassroom.name,
          academicYearId: academicYear.id,
          dailyLogEnabled: dto.newClassroom.dailyLogEnabled ?? false,
        });
        classroomId = classroom.id;
      } else if (dto.classroomId) {
        const classroom = assertFound(
          await classroomRepository.findByIdInSchool(schoolId, dto.classroomId),
          'Turma não encontrada',
        );
        classroomId = classroom.id;
      }

      const taken = await this.findTakenRegistrations(
        network.id,
        dto.students,
        studentRepository,
      );
      if (taken.size > 0) {
        throw new ConflictException({
          message:
            'Alguma matrícula foi cadastrada por outra pessoa enquanto você revisava. Refaça a importação.',
          details: dto.students
            .filter((student) => taken.has(student.registrationNumber))
            .map((student) => ({
              field: student.registrationNumber,
              issue: 'Matrícula já cadastrada na rede.',
            })),
        });
      }

      const created = await studentRepository.createMany(
        dto.students.map((student) => ({
          name: student.name,
          registrationNumber: student.registrationNumber,
          // A planilha tem só nome e matrícula (formato mínimo pedido).
          // Data de nascimento é NOT NULL no schema desde a Fase 1 e não
          // pode ser inventada — fica no epoch como marcador explícito de
          // "não informado", a ser completado no cadastro do aluno.
          dateOfBirth: '1970-01-01',
          schoolId,
          networkId: network.id,
        })),
      );

      let enrolled = 0;
      if (classroomId) {
        await enrollmentRepository.createMany(
          created.map((student) => ({
            studentId: student.id,
            classroomId: classroomId,
            schoolId,
            startDate: new Date(),
          })),
        );
        enrolled = created.length;
      }

      return { imported: created.length, enrolled, classroomId };
    });
  }

  private async parseRows(buffer: Buffer): Promise<{
    totalRows: number;
    rows: { rowNumber: number; name: string; registrationNumber: string }[];
    rowErrors: ImportRowError[];
  }> {
    const workbook = new Workbook();
    try {
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException(
        'Não foi possível ler a planilha. Confira se o arquivo é um .xlsx válido.',
      );
    }

    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new BadRequestException('A planilha está vazia.');
    }

    const rows: {
      rowNumber: number;
      name: string;
      registrationNumber: string;
    }[] = [];
    const rowErrors: ImportRowError[] = [];
    const seenRegistrations = new Map<string, number>();
    let totalRows = 0;

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // cabeçalho
      const name = sanitizeCell(cellText(row.getCell(1).value));
      const registrationNumber = sanitizeCell(cellText(row.getCell(2).value));
      if (!name && !registrationNumber) return; // linha em branco no fim

      totalRows += 1;

      if (!name) {
        rowErrors.push(rowError(rowNumber, 'Nome não preenchido.'));
        return;
      }
      if (!registrationNumber) {
        rowErrors.push(rowError(rowNumber, 'Matrícula não preenchida.'));
        return;
      }
      const firstSeenAt = seenRegistrations.get(registrationNumber);
      if (firstSeenAt) {
        rowErrors.push(
          rowError(
            rowNumber,
            `Matrícula ${registrationNumber} repetida (já aparece na linha ${firstSeenAt}).`,
          ),
        );
        return;
      }
      seenRegistrations.set(registrationNumber, rowNumber);
      rows.push({ rowNumber, name, registrationNumber });
    });

    if (totalRows === 0) {
      throw new BadRequestException(
        'A planilha não tem nenhum aluno preenchido.',
      );
    }
    if (totalRows > MAX_ROWS) {
      throw new BadRequestException(
        `A planilha tem ${totalRows} linhas; o limite por importação é ${MAX_ROWS}.`,
      );
    }
    return { totalRows, rows, rowErrors };
  }

  private async findTakenRegistrations(
    networkId: string,
    rows: { registrationNumber: string }[],
    studentRepository: StudentRepository = this.studentRepository,
  ): Promise<Set<string>> {
    if (rows.length === 0) return new Set();
    const existing = await studentRepository.findManyByRegistrationNumbers(
      networkId,
      rows.map((row) => row.registrationNumber),
    );
    return new Set(
      existing
        .map((student) => student.registrationNumber)
        .filter(
          (registrationNumber): registrationNumber is string =>
            registrationNumber !== null,
        ),
    );
  }
}
