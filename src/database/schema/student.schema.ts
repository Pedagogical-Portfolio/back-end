import {
  pgTable,
  uuid,
  text,
  date,
  boolean,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { educationNetworks } from './educationNetwork.schema';

// Entity not detailed in the Guia de Implementação V3 (seção 3) beyond
// alunoId references in MatriculaTurma/VinculoResponsavel/RegistroPedagogico.
// schoolId is denormalized here (instead of derived only via
// Enrollment -> Classroom -> AcademicYear -> School) to simplify the
// mandatory tenant filter on Student queries (golden rule, seção 9.1) —
// decision confirmed with the user.
export const students = pgTable(
  'students',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    // Nullable: os alunos já cadastrados antes da adaptação para Secretaria
    // não têm matrícula, e exigir um número inventado seria pior que o campo
    // vazio. A importação por planilha sempre preenche.
    registrationNumber: text('registration_number'),
    dateOfBirth: date('date_of_birth').notNull(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    // Denormalizado a partir de School (mesma filosofia já aplicada a
    // schoolId): sem ele não há como impor no BANCO a unicidade da matrícula
    // por rede — só na aplicação, que é sujeita a corrida.
    networkId: uuid('network_id')
      .notNull()
      .references(() => educationNetworks.id),
    // Legal guardian's consent to use the student's image — blocks media
    // upload for this student while false (seção 9.9).
    imageConsentGiven: boolean('image_consent_given').notNull().default(false),
    imageConsentDate: timestamp('image_consent_date'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  // Matrícula é única na REDE (decisão do usuário): o mesmo aluno não pode
  // ser cadastrado duas vezes em escolas diferentes da mesma secretaria.
  // Postgres permite múltiplos NULL num unique, então cadastros antigos sem
  // matrícula não conflitam entre si.
  (table) => [unique().on(table.networkId, table.registrationNumber)],
);
