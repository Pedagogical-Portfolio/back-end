import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { reportCycles } from './reportCycle.schema';
import { classrooms } from './classroom.schema';
import { users } from './user.schema';

// EntregaRelatorio (Bloco 2). Uma por (ciclo, professor, turma, type) —
// gerada automaticamente na criação do CicloRelatorio, nunca pelo
// Professor. `type` existe porque a entrega de uma etapa não é mais um
// arquivo só: é 3 blocos independentes (Frequência/Avaliação/Conteúdo),
// cada um com seu próprio arquivo e ciclo de aprovação — daí a trave
// única incluir `type` (antes era só ciclo+professor+turma).
//
// "Atrasado" não é um status persistido: é derivado na leitura
// (status = 'pending' AND dueDate < agora). Persistir um status de atraso
// exigiria um job só para promover registros quando o prazo vence, e a
// regra de negócio diz que a entrega continua aceita após o prazo — o
// 'pending' já descreve esse estado corretamente.
export const reportSubmissions = pgTable(
  'report_submissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    reportCycleId: uuid('report_cycle_id')
      .notNull()
      .references(() => reportCycles.id),
    teacherId: uuid('teacher_id')
      .notNull()
      .references(() => users.id),
    classroomId: uuid('classroom_id')
      .notNull()
      .references(() => classrooms.id),
    // 'frequencia' | 'avaliacao' | 'conteudo' — ver
    // report-submissions/report-submission-types.const.ts.
    type: text('type').notNull(),
    // 'pending' | 'submitted' | 'in_review' | 'returned' | 'approved'
    status: text('status').notNull().default('pending'),
    // Caminho no StorageService, nunca uma URL assinada — URLs assinadas
    // expiram; a URL de leitura é gerada sob demanda (CLAUDE.md, seção
    // "Regras de negócio críticas").
    filePath: text('file_path'),
    fileName: text('file_name'),
    fileSize: integer('file_size'),
    teacherNotes: text('teacher_notes'),
    submittedAt: timestamp('submitted_at'),
    reviewedById: uuid('reviewed_by_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    returnReason: text('return_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    unique().on(
      table.reportCycleId,
      table.teacherId,
      table.classroomId,
      table.type,
    ),
  ],
);
