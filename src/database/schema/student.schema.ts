import {
  pgTable,
  uuid,
  text,
  date,
  boolean,
  timestamp,
  unique,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { schools } from './school.schema';
import { educationNetworks } from './educationNetwork.schema';

export const students = pgTable(
  'students',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    // Nullable: alunos anteriores à adaptação para Secretaria não têm matrícula.
    registrationNumber: text('registration_number'),
    dateOfBirth: date('date_of_birth').notNull(),
    // Telefone da família para a escola ligar (ex.: alerta de faltas); opcional, já formatado.
    contactPhone: text('contact_phone'),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    // Denormalizado para impor no banco a matrícula única por rede.
    networkId: uuid('network_id')
      .notNull()
      .references(() => educationNetworks.id),
    // Sem consentimento, o upload de mídia do aluno é bloqueado.
    imageConsentGiven: boolean('image_consent_given').notNull().default(false),
    imageConsentDate: timestamp('image_consent_date'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  // Matrícula única na rede; NULLs não colidem (cadastros antigos).
  (table) => [
    unique().on(table.networkId, table.registrationNumber),
    check(
      'students_contact_phone_format',
      sql`${table.contactPhone} is null or ${table.contactPhone} ~ '^[(][0-9]{2}[)] [0-9]{4,5}-[0-9]{4}$'`,
    ),
  ],
);
