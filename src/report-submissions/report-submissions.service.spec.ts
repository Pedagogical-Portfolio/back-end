import { ReportSubmissionsService } from './report-submissions.service';
import type { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import type { ReportCycleRepository } from '../database/repositories/reportCycle.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { StorageService } from '../storage/storage.service';
import type { NotificationsService } from '../notifications/notifications.service';

const SCHOOL_ID = 'school-1';

describe('ReportSubmissionsService.getStats', () => {
  function buildService(byStatus: Record<string, number>) {
    const reportSubmissionRepository = {
      countByStatus: jest.fn().mockResolvedValue(byStatus),
    } as unknown as ReportSubmissionRepository;

    return new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      {} as UserRepository,
      {} as StorageService,
      {} as NotificationsService,
    );
  }

  it('computes awaitingReview from submitted + in_review', async () => {
    const service = buildService({
      pending: 2,
      submitted: 3,
      in_review: 1,
      approved: 4,
    });
    const stats = await service.getStats(SCHOOL_ID);
    expect(stats.total).toBe(10);
    expect(stats.awaitingReview).toBe(4);
  });

  it('computes deliveryRate as everything that left pending, rounded', async () => {
    const service = buildService({ pending: 3, submitted: 0, approved: 7 });
    const stats = await service.getStats(SCHOOL_ID);
    expect(stats.total).toBe(10);
    expect(stats.deliveryRate).toBe(70);
  });

  it('returns a null deliveryRate when there are no submissions at all', async () => {
    const service = buildService({});
    const stats = await service.getStats(SCHOOL_ID);
    expect(stats.total).toBe(0);
    expect(stats.deliveryRate).toBeNull();
  });

  it('treats returned submissions as delivered, not pending', async () => {
    // "Devolvido" significa que o professor já entregou pelo menos uma vez —
    // não deve contar como se nada tivesse sido feito.
    const service = buildService({ pending: 1, returned: 1 });
    const stats = await service.getStats(SCHOOL_ID);
    expect(stats.deliveryRate).toBe(50);
  });
});

describe('ReportSubmissionsService.findMine', () => {
  // O Professor não tem acesso a GET /report-cycles (só principal/coordinator
  // podem listar ciclos), então "minhas entregas" precisa devolver
  // título/prazo do ciclo já resolvidos pelo backend.
  it('enriches each submission with its report cycle title and due date', async () => {
    const submission = {
      id: 'sub-1',
      reportCycleId: 'cycle-1',
      teacherId: 'teacher-1',
      classroomId: 'classroom-1',
      status: 'pending',
    };
    const reportSubmissionRepository = {
      findManyFiltered: jest.fn().mockResolvedValue({
        data: [submission],
        meta: { page: 1, pageSize: 20, total: 1 },
      }),
    } as unknown as ReportSubmissionRepository;
    const dueDate = new Date('2026-12-01T00:00:00.000Z');
    const reportCycleRepository = {
      findManyByIdsInSchool: jest
        .fn()
        .mockResolvedValue([{ id: 'cycle-1', title: '1º Bimestre', dueDate }]),
    } as unknown as ReportCycleRepository;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      reportCycleRepository,
      {} as UserRepository,
      {} as StorageService,
      {} as NotificationsService,
    );

    const result = await service.findMine(SCHOOL_ID, 'teacher-1', {});

    expect(reportCycleRepository.findManyByIdsInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      ['cycle-1'],
    );
    expect(result.data[0]).toMatchObject({
      id: 'sub-1',
      reportCycleTitle: '1º Bimestre',
      reportCycleDueDate: dueDate,
    });
  });

  it('falls back to a generic title when the cycle cannot be resolved', async () => {
    const reportSubmissionRepository = {
      findManyFiltered: jest.fn().mockResolvedValue({
        data: [{ id: 'sub-1', reportCycleId: 'missing-cycle' }],
        meta: { page: 1, pageSize: 20, total: 1 },
      }),
    } as unknown as ReportSubmissionRepository;
    const reportCycleRepository = {
      findManyByIdsInSchool: jest.fn().mockResolvedValue([]),
    } as unknown as ReportCycleRepository;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      reportCycleRepository,
      {} as UserRepository,
      {} as StorageService,
      {} as NotificationsService,
    );

    const result = await service.findMine(SCHOOL_ID, 'teacher-1', {});

    expect(result.data[0].reportCycleTitle).toBe('Ciclo de relatório');
    expect(result.data[0].reportCycleDueDate).toBeNull();
  });
});

describe('ReportSubmissionsService.uploadFile', () => {
  // Coordenador aprova/devolve tanto quanto o Diretor (mesmo @Roles do
  // ReportSubmissionsController) — antes desta correção só o Diretor era
  // avisado de uma nova entrega, deixando o Coordenador sem sinal nenhum.
  it('notifies both principals and coordinators, not just principals', async () => {
    const submission = {
      id: 'sub-1',
      teacherId: 'teacher-1',
      status: 'pending',
    };
    const reportSubmissionRepository = {
      findByIdInSchool: jest.fn().mockResolvedValue(submission),
      update: jest
        .fn()
        .mockResolvedValue({ ...submission, status: 'submitted' }),
    } as unknown as ReportSubmissionRepository;
    const userRepository = {
      findManyActiveByRoleInSchool: jest.fn((_schoolId: string, role: string) =>
        Promise.resolve(
          role === 'principal'
            ? [{ id: 'principal-1' }]
            : [{ id: 'coordinator-1' }],
        ),
      ),
    } as unknown as UserRepository;
    const storageService = {
      uploadArquivo: jest.fn().mockResolvedValue(undefined),
    } as unknown as StorageService;
    const notificationsService = {
      notifyMany: jest.fn().mockResolvedValue(undefined),
    } as unknown as NotificationsService;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      userRepository,
      storageService,
      notificationsService,
    );

    await service.uploadFile(SCHOOL_ID, 'teacher-1', 'sub-1', {
      buffer: Buffer.from('%PDF-1.4'),
      originalName: 'relatorio.pdf',
      mimeType: 'application/pdf',
    });

    expect(notificationsService.notifyMany).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.arrayContaining(['principal-1', 'coordinator-1']),
      expect.objectContaining({ type: 'report_submission_submitted' }),
    );
  });

  // teacherNotes existia como coluna desde o schema original, mas nenhum
  // DTO expunha um jeito de escrever nela.
  it('stores the optional teacherNotes alongside the file, replacing any previous note', async () => {
    const reportSubmissionRepository = {
      findByIdInSchool: jest.fn().mockResolvedValue({
        id: 'sub-1',
        teacherId: 'teacher-1',
        status: 'pending',
      }),
      update: jest.fn().mockResolvedValue({ id: 'sub-1', status: 'submitted' }),
    } as unknown as ReportSubmissionRepository;
    const userRepository = {
      findManyActiveByRoleInSchool: jest.fn().mockResolvedValue([]),
    } as unknown as UserRepository;
    const storageService = {
      uploadArquivo: jest.fn().mockResolvedValue(undefined),
    } as unknown as StorageService;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      userRepository,
      storageService,
      {
        notifyMany: jest.fn().mockResolvedValue(undefined),
      } as unknown as NotificationsService,
    );

    await service.uploadFile(
      SCHOOL_ID,
      'teacher-1',
      'sub-1',
      {
        buffer: Buffer.from('%PDF-1.4'),
        originalName: 'relatorio.pdf',
        mimeType: 'application/pdf',
      },
      'Atraso justificado por licença médica.',
    );

    expect(reportSubmissionRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({
        teacherNotes: 'Atraso justificado por licença médica.',
      }),
    );
  });

  it('clears the previous note when none is provided on re-upload', async () => {
    const reportSubmissionRepository = {
      findByIdInSchool: jest.fn().mockResolvedValue({
        id: 'sub-1',
        teacherId: 'teacher-1',
        status: 'returned',
      }),
      update: jest.fn().mockResolvedValue({ id: 'sub-1', status: 'submitted' }),
    } as unknown as ReportSubmissionRepository;
    const userRepository = {
      findManyActiveByRoleInSchool: jest.fn().mockResolvedValue([]),
    } as unknown as UserRepository;
    const storageService = {
      uploadArquivo: jest.fn().mockResolvedValue(undefined),
    } as unknown as StorageService;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      userRepository,
      storageService,
      {
        notifyMany: jest.fn().mockResolvedValue(undefined),
      } as unknown as NotificationsService,
    );

    await service.uploadFile(SCHOOL_ID, 'teacher-1', 'sub-1', {
      buffer: Buffer.from('%PDF-1.4'),
      originalName: 'relatorio-v2.pdf',
      mimeType: 'application/pdf',
    });

    expect(reportSubmissionRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({ teacherNotes: null }),
    );
  });

  // Achado na verificação em navegador do perfil Pedagogo: reenviar um
  // relatório devolvido reabria o status pra 'submitted' (decisão já
  // implementada), mas reviewedById/reviewedAt continuavam apontando pra
  // quem revisou o ARQUIVO ANTERIOR — MyReportSubmissionsPage lia isso e
  // mostrava "Aprovado por <revisor antigo>" num relatório que, de novo,
  // só está entregue, esperando revisão do arquivo novo.
  it('clears the previous reviewer/review date on re-upload, since it belongs to the file being replaced', async () => {
    const reportSubmissionRepository = {
      findByIdInSchool: jest.fn().mockResolvedValue({
        id: 'sub-1',
        teacherId: 'teacher-1',
        status: 'returned',
        reviewedById: 'pedagogue-1',
        reviewedAt: new Date('2026-01-01'),
      }),
      update: jest.fn().mockResolvedValue({ id: 'sub-1', status: 'submitted' }),
    } as unknown as ReportSubmissionRepository;
    const userRepository = {
      findManyActiveByRoleInSchool: jest.fn().mockResolvedValue([]),
    } as unknown as UserRepository;
    const storageService = {
      uploadArquivo: jest.fn().mockResolvedValue(undefined),
    } as unknown as StorageService;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      userRepository,
      storageService,
      {
        notifyMany: jest.fn().mockResolvedValue(undefined),
      } as unknown as NotificationsService,
    );

    await service.uploadFile(SCHOOL_ID, 'teacher-1', 'sub-1', {
      buffer: Buffer.from('%PDF-1.4'),
      originalName: 'relatorio-corrigido.pdf',
      mimeType: 'application/pdf',
    });

    expect(reportSubmissionRepository.update).toHaveBeenCalledWith(
      'sub-1',
      expect.objectContaining({ reviewedById: null, reviewedAt: null }),
    );
  });
});

describe('ReportSubmissionsService.approve', () => {
  // Antes desta correção, approve() atualizava o status mas nunca avisava o
  // professor — diferente de returnSubmission(), que sempre notificou. O
  // professor ficava sem nenhum sinal de que o relatório foi aceito.
  it('notifies the teacher once the submission is approved', async () => {
    const submission = {
      id: 'sub-1',
      reportCycleId: 'cycle-1',
      teacherId: 'teacher-1',
      status: 'submitted',
    };
    const reportSubmissionRepository = {
      findByIdInSchool: jest.fn().mockResolvedValue(submission),
      update: jest
        .fn()
        .mockResolvedValue({ ...submission, status: 'approved' }),
    } as unknown as ReportSubmissionRepository;
    const reportCycleRepository = {
      findByIdInSchool: jest
        .fn()
        .mockResolvedValue({ id: 'cycle-1', title: '1º Bimestre' }),
    } as unknown as ReportCycleRepository;
    const notificationsService = {
      notifyMany: jest.fn().mockResolvedValue(undefined),
    } as unknown as NotificationsService;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      reportCycleRepository,
      {} as UserRepository,
      {} as StorageService,
      notificationsService,
    );

    await service.approve(SCHOOL_ID, 'sub-1', 'reviewer-1');

    expect(notificationsService.notifyMany).toHaveBeenCalledWith(
      SCHOOL_ID,
      ['teacher-1'],
      expect.objectContaining({ type: 'report_submission_approved' }),
    );
  });
});

describe('ReportSubmissionsService.findAll', () => {
  // reviewedById já existia no modelo, mas nenhuma tela mostrava quem
  // aprovou/devolveu — numa escola com mais de um revisor, essa informação
  // só existia consultando o log de auditoria direto no banco.
  it('resolves reviewedById into a reviewer name', async () => {
    const reportSubmissionRepository = {
      findManyFiltered: jest.fn().mockResolvedValue({
        data: [
          { id: 'sub-1', reviewedById: 'reviewer-1', status: 'approved' },
          { id: 'sub-2', reviewedById: null, status: 'pending' },
        ],
        meta: { page: 1, pageSize: 20, total: 2 },
      }),
    } as unknown as ReportSubmissionRepository;
    const userRepository = {
      findManyByIds: jest
        .fn()
        .mockResolvedValue([{ id: 'reviewer-1', name: 'Coordenadora Marta' }]),
    } as unknown as UserRepository;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      userRepository,
      {} as StorageService,
      {} as NotificationsService,
    );

    const result = await service.findAll(SCHOOL_ID, {});

    expect(result.data[0].reviewedByName).toBe('Coordenadora Marta');
    expect(result.data[1].reviewedByName).toBeNull();
    expect(userRepository.findManyByIds).toHaveBeenCalledWith(['reviewer-1']);
  });

  it('skips the user lookup entirely when nothing has been reviewed yet', async () => {
    const reportSubmissionRepository = {
      findManyFiltered: jest.fn().mockResolvedValue({
        data: [{ id: 'sub-1', reviewedById: null, status: 'pending' }],
        meta: { page: 1, pageSize: 20, total: 1 },
      }),
    } as unknown as ReportSubmissionRepository;
    const userRepository = {
      findManyByIds: jest.fn(),
    } as unknown as UserRepository;

    const service = new ReportSubmissionsService(
      reportSubmissionRepository,
      {} as ReportCycleRepository,
      userRepository,
      {} as StorageService,
      {} as NotificationsService,
    );

    await service.findAll(SCHOOL_ID, {});

    expect(userRepository.findManyByIds).not.toHaveBeenCalled();
  });
});
