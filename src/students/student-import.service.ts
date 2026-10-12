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
import {
  type ImportRowError,
  rowError,
  sanitizeCell,
  cellText,
} from '../common/utils/xlsx-import.util';
import { ConfirmImportDto } from './dto/confirm-import.dto';
import { assertCurrentSchoolYear } from '../common/utils/current-school-year.util';

export type { ImportRowError };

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

// Teto contra arquivo absurdo, com folga larga para uso real.
const MAX_ROWS = 1000;
export const MAX_IMPORT_FILE_SIZE_BYTES = 2 * 1024 * 1024;

const ACCEPTED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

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

  // Não grava nada; linha inválida vira rowError sem derrubar as demais.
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

  // Duplicidade reconferida: o banco pode ter mudado desde a prévia.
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
        assertCurrentSchoolYear(academicYear.year);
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
          // Data de nascimento é NOT NULL e não vem na planilha: o epoch marca "não informado".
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
      if (rowNumber === 1) return;
      const name = sanitizeCell(cellText(row.getCell(1).value));
      const registrationNumber = sanitizeCell(cellText(row.getCell(2).value));
      if (!name && !registrationNumber) return;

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
    return new Set(
      await studentRepository.findRegistrationNumbersInUse(
        networkId,
        rows.map((row) => row.registrationNumber),
      ),
    );
  }
}
