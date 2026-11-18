import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Workbook } from 'exceljs';
import { StudentImportService } from './student-import.service';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { TransactionManager } from '../database/transaction-manager';
import { currentSchoolYear } from '../common/utils/current-school-year.util';

const SCHOOL_ID = 'school-1';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function buildSpreadsheet(
  rows: (string | number | Date)[][],
): Promise<Buffer> {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('Alunos');
  sheet.addRow([
    'Nome',
    'Matrícula',
    'Data de nascimento',
    'Número de contato',
  ]);
  rows.forEach((row) => sheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function buildService(
  overrides: {
    studentRepository?: Partial<StudentRepository>;
    enrollmentRepository?: Partial<EnrollmentRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    academicYearRepository?: Partial<AcademicYearRepository>;
  } = {},
) {
  const createMany = jest
    .fn()
    .mockImplementation((values: { name: string }[]) =>
      Promise.resolve(
        values.map((value, index) => ({ ...value, id: `s${index}` })),
      ),
    );
  const enrollCreateMany = jest.fn().mockResolvedValue([]);
  const findRegistrationNumbersInUse = jest.fn().mockResolvedValue([]);
  const findByIdInSchool = jest.fn().mockResolvedValue({ id: 'classroom-1' });
  const createInSchool = jest
    .fn()
    .mockResolvedValue({ id: 'new-classroom-1', name: 'Turma nova' });
  const findAcademicYearByIdInSchool = jest
    .fn()
    .mockResolvedValue({ id: 'year-1', year: currentSchoolYear() });

  const studentRepository = {
    findRegistrationNumbersInUse,
    withTransaction: jest.fn().mockReturnValue({
      createMany,
      findRegistrationNumbersInUse,
    }),
    ...overrides.studentRepository,
  } as unknown as StudentRepository;

  const enrollmentRepository = {
    withTransaction: jest
      .fn()
      .mockReturnValue({ createMany: enrollCreateMany }),
    ...overrides.enrollmentRepository,
  } as unknown as EnrollmentRepository;

  const educationNetworkRepository = {
    findBySchoolId: jest.fn().mockResolvedValue({ id: 'network-1' }),
  } as unknown as EducationNetworkRepository;

  const classroomRepository = {
    findByIdInSchool,
    withTransaction: jest
      .fn()
      .mockReturnValue({ findByIdInSchool, createInSchool }),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;

  const academicYearRepository = {
    withTransaction: jest
      .fn()
      .mockReturnValue({ findByIdInSchool: findAcademicYearByIdInSchool }),
    ...overrides.academicYearRepository,
  } as unknown as AcademicYearRepository;

  const transactionManager = {
    run: jest.fn((callback: (tx: unknown) => unknown) => callback({})),
  } as unknown as TransactionManager;

  return {
    service: new StudentImportService(
      studentRepository,
      educationNetworkRepository,
      classroomRepository,
      academicYearRepository,
      enrollmentRepository,
      transactionManager,
    ),
    createMany,
    enrollCreateMany,
    findRegistrationNumbersInUse,
    findByIdInSchool,
    createInSchool,
    findAcademicYearByIdInSchool,
  };
}

describe('StudentImportService.previewImport', () => {
  it('reports every valid row without writing anything', async () => {
    const { service, createMany } = buildService();
    const buffer = await buildSpreadsheet([
      ['Maria Silva', '2026001'],
      ['João Pedro', '2026002'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.totalRows).toBe(2);
    expect(result.validRows).toEqual([
      { name: 'Maria Silva', registrationNumber: '2026001' },
      { name: 'João Pedro', registrationNumber: '2026002' },
    ]);
    expect(result.rowErrors).toEqual([]);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('rejects a file that is not a spreadsheet', async () => {
    const { service } = buildService();

    await expect(
      service.previewImport(SCHOOL_ID, {
        buffer: Buffer.from('not a spreadsheet'),
        mimeType: 'application/pdf',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps valid rows and reports invalid ones separately, counting both toward totalRows', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['Maria Silva', '2026001'],
      ['Sem matrícula', ''],
      ['', '2026099'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.totalRows).toBe(3);
    expect(result.validRows).toEqual([
      { name: 'Maria Silva', registrationNumber: '2026001' },
    ]);
    expect(result.rowErrors).toEqual([
      {
        field: 'Linha 3',
        issue: expect.stringContaining('Matrícula') as string,
      },
      { field: 'Linha 4', issue: expect.stringContaining('Nome') as string },
    ]);
  });

  it('detects a registration number repeated inside the file itself', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['Maria Silva', '2026001'],
      ['Outro Aluno', '2026001'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.validRows).toEqual([
      { name: 'Maria Silva', registrationNumber: '2026001' },
    ]);
    expect(result.rowErrors).toEqual([
      {
        field: 'Linha 3',
        issue: expect.stringContaining('repetida') as string,
      },
    ]);
  });

  it('moves a registration number already used elsewhere in the network into rowErrors', async () => {
    const { service } = buildService({
      studentRepository: {
        findRegistrationNumbersInUse: jest.fn().mockResolvedValue(['2026001']),
      },
    });
    const buffer = await buildSpreadsheet([['Maria Silva', '2026001']]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.validRows).toEqual([]);
    expect(result.rowErrors).toEqual([
      {
        field: 'Linha 2',
        issue: expect.stringContaining('já cadastrada') as string,
      },
    ]);
  });

  it('neutralises a cell that would be read back as a formula', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['=HYPERLINK("http://x")', '2026001'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.validRows[0].name.startsWith("'")).toBe(true);
  });

  it('reads the date of birth typed as text or stored as an Excel date', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['Maria Silva', '2026001', '15/03/2021'],
      ['João Pedro', '2026002', new Date(Date.UTC(2022, 0, 31))],
      ['Ana Lima', '2026003', '2021-12-01'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.rowErrors).toEqual([]);
    expect(result.validRows.map((row) => row.dateOfBirth)).toEqual([
      '2021-03-15',
      '2022-01-31',
      '2021-12-01',
    ]);
  });

  it('accepts a row without a date of birth, leaving it out of the preview', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([['Maria Silva', '2026001', '  ']]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.rowErrors).toEqual([]);
    expect(result.validRows).toEqual([
      { name: 'Maria Silva', registrationNumber: '2026001' },
    ]);
  });

  it.each([
    ['an impossible date', '31/02/2021', 'inválida'],
    ['text that is not a date', 'março de 2021', 'inválida'],
    ['a date in the future', '01/01/2999', 'futuro'],
  ])(
    'reports %s without dropping the other rows',
    async (_case, value, issue) => {
      const { service } = buildService();
      const buffer = await buildSpreadsheet([
        ['Maria Silva', '2026001', value],
        ['João Pedro', '2026002', '15/03/2021'],
      ]);

      const result = await service.previewImport(SCHOOL_ID, {
        buffer,
        mimeType: XLSX_MIME,
      });

      expect(result.totalRows).toBe(2);
      expect(result.validRows.map((row) => row.name)).toEqual(['João Pedro']);
      expect(result.rowErrors).toEqual([
        { field: 'Linha 2', issue: expect.stringContaining(issue) as string },
      ]);
    },
  );

  it('builds a downloadable template whose example rows pass the import itself', async () => {
    const { service } = buildService();

    const buffer = await service.buildTemplate();
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const header = workbook.worksheets[0].getRow(1);

    expect(header.getCell(1).value).toBe('Nome');
    expect(header.getCell(2).value).toBe('Matrícula');
    expect(header.getCell(3).value).toBe('Data de nascimento');
    expect(header.getCell(4).value).toBe('Número de contato');

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });
    expect(result.rowErrors).toEqual([]);
    expect(result.validRows.map((row) => row.dateOfBirth)).toEqual([
      '2021-03-15',
      '2021-09-02',
    ]);
  });
});

describe('StudentImportService — contact phone', () => {
  it('reads the contact phone in any common format and keeps the single masked one', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['Maria Silva', '2026001', '15/03/2021', '31987654321'],
      ['João Pedro', '2026002', '', '+55 (31) 3456-7890'],
      ['Ana Lima', '2026003', '', ''],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.rowErrors).toEqual([]);
    expect(result.validRows.map((row) => row.contactPhone)).toEqual([
      '(31) 98765-4321',
      '(31) 3456-7890',
      undefined,
    ]);
  });

  it('keeps the sheet valid without the column, for files from before it existed', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([['Maria Silva', '2026001']]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.rowErrors).toEqual([]);
    expect(result.validRows).toEqual([
      { name: 'Maria Silva', registrationNumber: '2026001' },
    ]);
  });

  it('reports an invalid phone on its own row without dropping the others', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['Maria Silva', '2026001', '', '12345'],
      ['João Pedro', '2026002', '', '(31) 98765-4321'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.validRows.map((row) => row.name)).toEqual(['João Pedro']);
    expect(result.rowErrors).toEqual([
      {
        field: 'Linha 2',
        issue: expect.stringContaining('Número de contato') as string,
      },
    ]);
  });

  it('saves the reviewed contact phone, and null when there is none', async () => {
    const { service, createMany } = buildService();

    await service.confirmImport(SCHOOL_ID, {
      students: [
        {
          name: 'Maria Silva',
          registrationNumber: '2026001',
          contactPhone: '(31) 98765-4321',
        },
        { name: 'João Pedro', registrationNumber: '2026002' },
      ],
    });

    expect(createMany).toHaveBeenCalledWith([
      expect.objectContaining({ contactPhone: '(31) 98765-4321' }),
      expect.objectContaining({ contactPhone: null }),
    ]);
  });
});

describe('StudentImportService.confirmImport', () => {
  const students = [{ name: 'Maria Silva', registrationNumber: '2026001' }];

  it('creates the reviewed students without a classroom', async () => {
    const { service, createMany, enrollCreateMany } = buildService();

    const result = await service.confirmImport(SCHOOL_ID, { students });

    expect(result).toEqual({ imported: 1, enrolled: 0, classroomId: null });
    expect(createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'Maria Silva',
        registrationNumber: '2026001',
        schoolId: SCHOOL_ID,
        networkId: 'network-1',
      }),
    ]);
    expect(enrollCreateMany).not.toHaveBeenCalled();
  });

  it('saves the reviewed date of birth, and marks a missing one as not informed', async () => {
    const { service, createMany } = buildService();

    await service.confirmImport(SCHOOL_ID, {
      students: [
        {
          name: 'Maria Silva',
          registrationNumber: '2026001',
          dateOfBirth: '2021-03-15',
        },
        { name: 'João Pedro', registrationNumber: '2026002' },
      ],
    });

    expect(createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        registrationNumber: '2026001',
        dateOfBirth: '2021-03-15',
      }),
      expect.objectContaining({
        registrationNumber: '2026002',
        dateOfBirth: '1970-01-01',
      }),
    ]);
  });

  it('enrolls the created students into an existing classroom', async () => {
    const { service, enrollCreateMany, findByIdInSchool } = buildService();

    const result = await service.confirmImport(SCHOOL_ID, {
      students,
      classroomId: 'classroom-1',
    });

    expect(findByIdInSchool).toHaveBeenCalledWith(SCHOOL_ID, 'classroom-1');
    expect(result).toEqual({
      imported: 1,
      enrolled: 1,
      classroomId: 'classroom-1',
    });
    expect(enrollCreateMany).toHaveBeenCalledWith([
      expect.objectContaining({
        classroomId: 'classroom-1',
        schoolId: SCHOOL_ID,
      }),
    ]);
  });

  it('creates a new classroom and enrolls the students into it', async () => {
    const {
      service,
      createInSchool,
      findAcademicYearByIdInSchool,
      enrollCreateMany,
    } = buildService();

    const result = await service.confirmImport(SCHOOL_ID, {
      students,
      newClassroom: { name: 'Turma nova', academicYearId: 'year-1' },
    });

    expect(findAcademicYearByIdInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      'year-1',
    );
    expect(createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ name: 'Turma nova', academicYearId: 'year-1' }),
    );
    expect(result).toEqual({
      imported: 1,
      enrolled: 1,
      classroomId: 'new-classroom-1',
    });
    expect(enrollCreateMany).toHaveBeenCalledWith([
      expect.objectContaining({ classroomId: 'new-classroom-1' }),
    ]);
  });

  it('rejects classroomId and newClassroom together', async () => {
    const { service } = buildService();

    await expect(
      service.confirmImport(SCHOOL_ID, {
        students,
        classroomId: 'classroom-1',
        newClassroom: { name: 'Turma nova', academicYearId: 'year-1' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an unknown academic year for a new classroom', async () => {
    const { service } = buildService({
      academicYearRepository: {
        withTransaction: jest.fn().mockReturnValue({
          findByIdInSchool: jest.fn().mockResolvedValue(undefined),
        }),
      },
    });

    await expect(
      service.confirmImport(SCHOOL_ID, {
        students,
        newClassroom: { name: 'Turma nova', academicYearId: 'year-x' },
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an unknown existing classroom', async () => {
    const { service } = buildService({
      classroomRepository: {
        withTransaction: jest.fn().mockReturnValue({
          findByIdInSchool: jest.fn().mockResolvedValue(undefined),
        }),
      },
    });

    await expect(
      service.confirmImport(SCHOOL_ID, { students, classroomId: 'unknown' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects confirmation when a registration number was taken since the preview, writing nothing', async () => {
    const { service, createMany, enrollCreateMany } = buildService({
      studentRepository: {
        withTransaction: jest.fn().mockReturnValue({
          createMany: jest.fn(),
          findRegistrationNumbersInUse: jest
            .fn()
            .mockResolvedValue(['2026001']),
        }),
      },
    });

    await expect(
      service.confirmImport(SCHOOL_ID, {
        students,
        classroomId: 'classroom-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(createMany).not.toHaveBeenCalled();
    expect(enrollCreateMany).not.toHaveBeenCalled();
  });
});
