import { pgTable, uuid, text, date, timestamp } from 'drizzle-orm/pg-core';
import { classrooms } from './classroom.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

// Conteúdo diário — "diário de bordo" da TURMA (não do aluno), sempre
// vinculado a 1+ Campos de Experiência da BNCC. Deliberadamente uma
// entidade separada de daily_logs (RelatorioDiario): aquele é por aluno,
// operacional (sono/alimentação/higiene/humor) e nunca tem BNCC; este é
// por turma, curricular, e sempre tem BNCC. Nomes parecidos ("diário"),
// dados diferentes — não confundir um com o outro.
export const classContents = pgTable('class_contents', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  classroomId: uuid('classroom_id')
    .notNull()
    .references(() => classrooms.id),
  date: date('date', { mode: 'string' }).notNull(),
  // Sem limite curto tipo o RegistroPedagogico (500) — decisão confirmada:
  // 2000 caracteres, validado na camada de DTO, não aqui no schema.
  text: text('text').notNull(),
  // Nomes de Campo de Experiência (ex.: 'O eu, o outro e o nós') — array
  // de texto, não FK: diferente de aluno/professor, "Campo de Experiência"
  // não é uma entidade própria no schema hoje, é só um atributo de texto
  // repetido em cada linha de bncc_competencies (experienceField). Uma
  // mesma atividade pode trabalhar mais de um Campo no mesmo dia, igual à
  // planilha de origem. Lista fechada validada no DTO (@IsIn), não aqui.
  experienceFields: text('experience_fields').array().notNull(),
  recordedById: uuid('recorded_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
