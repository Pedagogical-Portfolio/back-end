import 'dotenv/config';
import { randomBytes, createHash } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import * as schema from './schema';
import { generateAcademicTerms } from '../common/utils/generate-academic-terms.util';
import { listNationalHolidays } from '../common/utils/national-holidays.util';
import { REPORT_SUBMISSION_TYPES } from '../report-submissions/report-submission-types.const';
import { ASSESSMENT_ACTIONS_SEED } from './seed-data/assessment-actions.seed-data';
import {
  schools,
  users,
  academicYears,
  academicTerms,
  assessmentActions,
  assessmentEntries,
  classrooms,
  students,
  enrollments,
  guardianLinks,
  teacherAssignments,
  bnccCompetencies,
  educationNetworks,
  pedagogicalRecords,
  pedagogicalRecordCompetencies,
  attendanceRecords,
  classContents,
  classContentHighlights,
  calendarEvents,
  announcements,
  readReceipts,
  reportCycles,
  reportSubmissions,
  invites,
  auditLogs,
  errorLogs,
  notifications,
} from './schema';

const SALT_ROUNDS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

// Tudo relativo a "agora": a seed é rodada de novo antes de cada demonstração.
const now = new Date();
function daysFromNow(offsetDays: number): Date {
  return new Date(now.getTime() + offsetDays * DAY_MS);
}

// "Hoje" em UTC, como o backend.
function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}
function isWeekend(dateOnly: string): boolean {
  const day = new Date(`${dateOnly}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}
function lastSchoolDaysBefore(referenceDate: Date, count: number): string[] {
  const result: string[] = [];
  let offset = 0;
  while (result.length < count) {
    const candidate = toDateOnly(
      new Date(referenceDate.getTime() - offset * DAY_MS),
    );
    if (!isWeekend(candidate)) result.push(candidate);
    offset += 1;
  }
  return result.reverse();
}
function nextSaturday(referenceDate: Date): Date {
  const result = new Date(referenceDate);
  while (result.getUTCDay() !== 6) {
    result.setUTCDate(result.getUTCDate() + 1);
  }
  return result;
}

type DevelopmentLevel = 'exploring' | 'developing' | 'consolidated';
const LEVELS: DevelopmentLevel[] = ['exploring', 'developing', 'consolidated'];

const EVALUATIVE_DESCRIPTIONS = [
  'Participou ativamente da roda de conversa, compartilhando experiências com os colegas.',
  'Demonstrou interesse ao explorar novos materiais durante a atividade em grupo.',
  'Envolveu-se na brincadeira simbólica, negociando papéis com os colegas.',
  'Reconheceu e nomeou formas e cores durante a atividade de artes.',
  'Participou da atividade de movimento, explorando diferentes formas de deslocamento.',
  'Contou uma pequena história com início, meio e fim para o grupo.',
  'Colaborou na organização dos materiais após a atividade, sem ser solicitado(a).',
  'Demonstrou autonomia ao realizar a atividade proposta, pedindo ajuda apenas quando necessário.',
  'Reconheceu e nomeou formas e cores durante a atividade de artes.',
  'Explorou o próprio corpo em brincadeiras que envolviam variados movimentos.',
  'Dialogou com os colegas, expressando desejos e opiniões com clareza.',
];

const INFORMATIVE_DESCRIPTIONS = [
  'Trouxe atestado médico justificando a falta da semana anterior.',
  'A família comunicou alteração no responsável autorizado a buscar a criança.',
];

// Dados fictícios, escopo pequeno e fixo; rodar de novo sempre volta a este estado.
async function seed() {
  // TRUNCATE CASCADE apagaria dado real: proibido em produção.
  if (process.env.NODE_ENV === 'production') {
    console.error(
      'Seed de dados fictícios recusado: NODE_ENV=production. ' +
        'Este script nunca roda em produção — ver OPERATIONS.md.',
    );
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL não definida (ver .env.example)');
  }

  const client = postgres(connectionString);
  const db = drizzle(client, { schema });

  console.log('Limpando dados existentes...');
  await client`
    TRUNCATE TABLE
      education_networks, academic_terms, assessment_actions,
      assessment_entries,
      schools, users, academic_years, classrooms, students, enrollments,
      guardian_links, teacher_assignments, bncc_competencies,
      pedagogical_records, pedagogical_record_competencies,
      attendance_records, class_contents, class_content_highlights,
      calendar_events, calendar_event_classrooms,
      announcements,
      read_receipts, report_cycles, report_submissions, invites,
      audit_logs, error_logs, notifications
    RESTART IDENTITY CASCADE
  `;

  console.log('Criando rede de ensino, escola-piloto e usuários...');

  // Instituição fictícia: nada no código é específico de uma prefeitura real.
  const [network] = await db
    .insert(educationNetworks)
    .values({
      name: 'Rede Municipal de Ensino (dados fictícios para demonstração)',
      brandLine: 'PREFEITURA DE SÃO EXEMPLO',
      headerLine1: 'Prefeitura Municipal de São Exemplo',
      headerLine2: 'Estado de Minas Gerais',
      headerLine3: 'Secretaria Municipal de Educação',
      footerLine: 'Praça Central, 100 - Centro - São Exemplo-MG',
    })
    .returning();

  const [school] = await db
    .insert(schools)
    .values({
      name: 'Colégio Portfólio Pedagógico (dados fictícios para demonstração)',
      cnpj: '00.000.000/0001-00',
      networkId: network.id,
    })
    .returning();

  // E-mails e senhas fixos: os testes e2e dependem deles.
  const [
    coordinatorPasswordHash,
    supportPasswordHash,
    principalPasswordHash,
    pedagoguePasswordHash,
    teacherPasswordHash,
    guardianPasswordHash,
  ] = await Promise.all([
    hash('coordinator123', SALT_ROUNDS),
    hash('support123', SALT_ROUNDS),
    hash('principal123', SALT_ROUNDS),
    hash('pedagogue123', SALT_ROUNDS),
    hash('teacher123', SALT_ROUNDS),
    hash('guardian123', SALT_ROUNDS),
  ]);

  const [coordinator] = await db
    .insert(users)
    .values({
      name: 'Renata Souza Lima',
      email: 'coordenador@escola-piloto.dev',
      passwordHash: coordinatorPasswordHash,
      role: 'coordinator',
      schoolId: school.id,
    })
    .returning();

  await db.insert(users).values({
    name: 'Diego Martins',
    email: 'suporte@plataforma.dev',
    passwordHash: supportPasswordHash,
    role: 'support',
    schoolId: null,
  });

  const [principal] = await db
    .insert(users)
    .values({
      name: 'Fernando Castro',
      email: 'diretor@escola-piloto.dev',
      passwordHash: principalPasswordHash,
      role: 'principal',
      schoolId: school.id,
    })
    .returning();

  await db.insert(users).values({
    name: 'Larissa Fontes',
    email: 'pedagogo@escola-piloto.dev',
    passwordHash: pedagoguePasswordHash,
    role: 'pedagogue',
    schoolId: school.id,
  });

  console.log('Criando ciclos letivos...');

  const currentYearStart = daysFromNow(-180);
  const currentYearEnd = daysFromNow(120);
  const previousYearEnd = daysFromNow(-210);
  const previousYearStart = daysFromNow(-510);

  await db.insert(academicYears).values({
    schoolId: school.id,
    year: currentYearStart.getFullYear() - 1,
    startDate: previousYearStart,
    endDate: previousYearEnd,
    status: 'inactive',
  });

  const [currentAcademicYear] = await db
    .insert(academicYears)
    .values({
      schoolId: school.id,
      year: currentYearStart.getFullYear(),
      startDate: currentYearStart,
      endDate: currentYearEnd,
      status: 'active',
    })
    .returning();

  console.log('Criando etapas do ano letivo e catálogo de ações...');

  // A 1ª Etapa cai inteira no passado para vir 100% preenchida.
  const insertedTerms = await db
    .insert(academicTerms)
    .values(
      generateAcademicTerms(currentYearStart, currentYearEnd).map((term) => ({
        schoolId: school.id,
        academicYearId: currentAcademicYear.id,
        ...term,
      })),
    )
    .returning();
  const firstTerm = insertedTerms.find((term) => term.ordinal === 1)!;

  const insertedActions = await db
    .insert(assessmentActions)
    .values(
      ASSESSMENT_ACTIONS_SEED.map((action, index) => ({
        networkId: network.id,
        experienceField: action.experienceField,
        text: action.text,
        displayOrder: index + 1,
      })),
    )
    .returning();

  console.log('Criando turmas...');

  const classroomNames = ['Jardim I'];
  const insertedClassrooms = await db
    .insert(classrooms)
    .values(
      classroomNames.map((name) => ({
        name,
        academicYearId: currentAcademicYear.id,
        schoolId: school.id,
      })),
    )
    .returning();
  const [jardimI] = insertedClassrooms;

  console.log('Criando professor e atribuições...');

  const [teacher] = await db
    .insert(users)
    .values({
      name: 'Camila Rodrigues',
      email: 'professor@escola-piloto.dev',
      passwordHash: teacherPasswordHash,
      role: 'teacher',
      schoolId: school.id,
    })
    .returning();

  await db
    .insert(teacherAssignments)
    .values([
      { teacherId: teacher.id, classroomId: jardimI.id, schoolId: school.id },
    ]);

  console.log('Criando alunos e matrículas...');

  interface StudentDef {
    name: string;
    dateOfBirth: string;
    classroom: (typeof insertedClassrooms)[number];
    consent: boolean;
  }

  // Um aluno sem consentimento de imagem, de propósito (mostra o bloqueio de upload).
  const studentDefs: StudentDef[] = [
    {
      name: 'Arthur Gonçalves',
      dateOfBirth: '2021-05-06',
      classroom: jardimI,
      consent: true,
    },
    {
      name: 'Helena Castro',
      dateOfBirth: '2021-03-28',
      classroom: jardimI,
      consent: true,
    },
    {
      name: 'Lorenzo Machado',
      dateOfBirth: '2021-09-09',
      classroom: jardimI,
      consent: false,
    },
    {
      name: 'Maria Clara Reis',
      dateOfBirth: '2021-01-31',
      classroom: jardimI,
      consent: true,
    },
    {
      name: 'Bernardo Andrade',
      dateOfBirth: '2022-02-14',
      classroom: jardimI,
      consent: true,
    },
    {
      name: 'Isadora Farias',
      dateOfBirth: '2022-06-20',
      classroom: jardimI,
      consent: true,
    },
    {
      name: 'Sofia Andrade',
      dateOfBirth: '2020-04-15',
      classroom: jardimI,
      consent: true,
    },
  ];

  const insertedStudents = await db
    .insert(students)
    .values(
      studentDefs.map((definition) => ({
        name: definition.name,
        dateOfBirth: definition.dateOfBirth,
        schoolId: school.id,
        networkId: network.id,
        imageConsentGiven: definition.consent,
        imageConsentDate: definition.consent ? daysFromNow(-170) : null,
      })),
    )
    .returning();

  await db.insert(enrollments).values(
    insertedStudents.map((student, index) => ({
      studentId: student.id,
      classroomId: studentDefs[index].classroom.id,
      schoolId: school.id,
      startDate: currentYearStart,
    })),
  );

  console.log('Criando responsáveis e vínculos...');

  const studentByName = new Map(
    insertedStudents.map((student, index) => [
      studentDefs[index].name,
      student,
    ]),
  );

  const [marcosAndrade] = await db
    .insert(users)
    .values({
      name: 'Marcos Andrade',
      email: 'responsavel@escola-piloto.dev',
      passwordHash: guardianPasswordHash,
      role: 'guardian',
    })
    .returning();

  // Marcos Andrade tem 2 filhos: mostra o seletor de filho.
  const otherGuardianDefs = [
    {
      name: 'Luciana Gonçalves',
      email: 'luciana.goncalves@familia.dev',
      students: ['Arthur Gonçalves'],
    },
    {
      name: 'Ricardo Castro',
      email: 'ricardo.castro@familia.dev',
      students: ['Helena Castro'],
    },
    {
      name: 'Aline Machado',
      email: 'aline.machado@familia.dev',
      students: ['Lorenzo Machado'],
    },
    {
      name: 'Camila Reis',
      email: 'camila.reis@familia.dev',
      students: ['Maria Clara Reis'],
    },
    {
      name: 'Beatriz Farias',
      email: 'beatriz.farias@familia.dev',
      students: ['Isadora Farias'],
    },
  ];

  const insertedOtherGuardians = await db
    .insert(users)
    .values(
      otherGuardianDefs.map((definition) => ({
        name: definition.name,
        email: definition.email,
        passwordHash: guardianPasswordHash,
        role: 'guardian' as const,
      })),
    )
    .returning();

  const guardianLinkRows: (typeof guardianLinks.$inferInsert)[] = [];
  for (const studentName of ['Sofia Andrade', 'Bernardo Andrade']) {
    const student = studentByName.get(studentName);
    if (!student) continue;
    guardianLinkRows.push({
      studentId: student.id,
      guardianId: marcosAndrade.id,
      schoolId: school.id,
      approvedById: coordinator.id,
    });
  }
  otherGuardianDefs.forEach((definition, index) => {
    const guardian = insertedOtherGuardians[index];
    for (const studentName of definition.students) {
      const student = studentByName.get(studentName);
      if (!student) continue;
      guardianLinkRows.push({
        studentId: student.id,
        guardianId: guardian.id,
        schoolId: school.id,
        approvedById: coordinator.id,
      });
    }
  });
  await db.insert(guardianLinks).values(guardianLinkRows);

  console.log('Criando catálogo de competências BNCC (amostra fictícia)...');

  const insertedCompetencies = await db
    .insert(bnccCompetencies)
    .values([
      {
        code: 'EI-EO-01',
        description:
          'Conviver com crianças e adultos em pequenos e grandes grupos',
        experienceField: 'O eu, o outro e o nós',
      },
      {
        code: 'EI-CG-01',
        description:
          'Explorar o próprio corpo em brincadeiras que envolvam variados movimentos',
        experienceField: 'Corpo, gestos e movimentos',
      },
      {
        code: 'EI-TS-01',
        description:
          'Explorar sons produzidos com o próprio corpo e com objetos do ambiente',
        experienceField: 'Traços, sons, cores e formas',
      },
      {
        code: 'EI-EF-01',
        description:
          'Dialogar com crianças e adultos, expressando desejos, necessidades e opiniões',
        experienceField: 'Escuta, fala, pensamento e imaginação',
      },
      {
        code: 'EI-ET-01',
        description:
          'Explorar e descrever semelhanças e diferenças entre objetos e materiais',
        experienceField:
          'Espaços, tempos, quantidades, relações e transformações',
      },
    ])
    .returning();

  console.log('Criando registros pedagógicos de exemplo ("Novo registro")...');

  const recordInsertValues: (typeof pedagogicalRecords.$inferInsert)[] =
    studentDefs.map((definition, index) => {
      const isInformative = index === studentDefs.length - 1;
      return {
        description: isInformative
          ? INFORMATIVE_DESCRIPTIONS[index % INFORMATIVE_DESCRIPTIONS.length]
          : EVALUATIVE_DESCRIPTIONS[index % EVALUATIVE_DESCRIPTIONS.length],
        recordType: isInformative
          ? ('informative' as const)
          : ('evaluative' as const),
        studentId: insertedStudents[index].id,
        teacherId: teacher.id,
        schoolId: school.id,
        isDevelopmentMilestone: index === 0,
        recordedAt: daysFromNow(-(10 + index * 3)),
      };
    });

  const insertedRecords = await db
    .insert(pedagogicalRecords)
    .values(recordInsertValues)
    .returning();

  const competencyLinkRows: (typeof pedagogicalRecordCompetencies.$inferInsert)[] =
    [];
  insertedRecords.forEach((record, index) => {
    if (record.recordType === 'informative') return;
    const competency =
      insertedCompetencies[index % insertedCompetencies.length];
    competencyLinkRows.push({
      pedagogicalRecordId: record.id,
      bnccCompetencyId: competency.id,
      developmentLevel: LEVELS[index % LEVELS.length],
    });
  });
  await db.insert(pedagogicalRecordCompetencies).values(competencyLinkRows);

  console.log('Criando avaliação BNCC por Campo de Experiência (1ª Etapa)...');

  // 2ª e 3ª Etapas sem linha (= ainda não avaliadas); situação cíclica, não aleatória.
  const SITUATION_CYCLE = ['C', 'C', 'PC', 'PC', 'NC'] as const;
  const assessmentEntryRows = insertedStudents.flatMap(
    (student, studentIndex) =>
      insertedActions.map((action, actionIndex) => ({
        schoolId: school.id,
        studentId: student.id,
        actionId: action.id,
        termId: firstTerm.id,
        situation:
          SITUATION_CYCLE[
            (studentIndex + actionIndex) % SITUATION_CYCLE.length
          ],
        filledById: teacher.id,
        filledAt: daysFromNow(-90),
      })),
  );
  await db.insert(assessmentEntries).values(assessmentEntryRows);

  console.log('Criando frequência de exemplo...');

  const [attendanceDayOldest, attendanceDayMiddle, attendanceDayRecent] =
    lastSchoolDaysBefore(
      new Date(firstTerm.endDate.getTime() - 10 * DAY_MS),
      3,
    );
  const jardimIStudentIds = insertedStudents
    .filter((_, index) => studentDefs[index].classroom.id === jardimI.id)
    .map((student) => student.id);

  function attendanceRowsFor(
    classroomId: string,
    studentIds: string[],
    absentStudentId: string,
  ): (typeof attendanceRecords.$inferInsert)[] {
    const rows: (typeof attendanceRecords.$inferInsert)[] = [];
    for (const date of [
      attendanceDayOldest,
      attendanceDayMiddle,
      attendanceDayRecent,
    ]) {
      for (const studentId of studentIds) {
        const isAbsentDay =
          date === attendanceDayMiddle && studentId === absentStudentId;
        rows.push({
          schoolId: school.id,
          classroomId,
          studentId,
          date,
          presenceStatus: isAbsentDay ? 'absent_justified' : 'present',
          justification: isAbsentDay ? 'Consulta médica de rotina.' : null,
          confirmedAt: new Date(`${date}T14:30:00`),
          recordedById: teacher.id,
        });
      }
    }
    return rows;
  }

  await db
    .insert(attendanceRecords)
    .values(
      attendanceRowsFor(jardimI.id, jardimIStudentIds, jardimIStudentIds[0]),
    );

  console.log('Criando conteúdo diário de exemplo...');

  const insertedContentEntries = await db
    .insert(classContents)
    .values([
      {
        schoolId: school.id,
        classroomId: jardimI.id,
        date: attendanceDayOldest,
        text: 'Roda de conversa sobre a rotina da semana, seguida de brincadeira de faz de conta no cantinho da casinha.',
        experienceFields: [
          'O eu, o outro e o nós',
          'Escuta, fala, pensamento e imaginação',
        ],
        recordedById: teacher.id,
      },
      {
        schoolId: school.id,
        classroomId: jardimI.id,
        date: attendanceDayMiddle,
        text: 'Contação da história "A Casa Sonolenta", seguida de atividade de sequência lógica com os personagens.',
        experienceFields: [
          'Escuta, fala, pensamento e imaginação',
          'Espaços, tempos, quantidades, relações e transformações',
        ],
        recordedById: teacher.id,
      },
      {
        schoolId: school.id,
        classroomId: jardimI.id,
        date: attendanceDayRecent,
        text: 'Atividade de pintura com tinta guache explorando cores primárias, seguida de música e movimento no pátio.',
        experienceFields: [
          'Traços, sons, cores e formas',
          'Corpo, gestos e movimentos',
        ],
        recordedById: teacher.id,
      },
    ])
    .returning();
  const [, , contentEntryRecent] = insertedContentEntries;

  await db.insert(classContentHighlights).values([
    {
      classContentId: contentEntryRecent.id,
      studentId: jardimIStudentIds[0],
    },
  ]);

  console.log(
    'Criando calendário letivo da escola (feriados, recesso, sábado letivo)...',
  );

  const nationalHolidayDefs = listNationalHolidays(new Date().getFullYear())
    .filter((holiday) => !holiday.optional)
    .map((holiday) => ({
      title: holiday.name,
      description: holiday.name,
      category: 'national_holiday',
      startDate: new Date(holiday.date),
      endDate: new Date(holiday.date),
    }));
  await db.insert(calendarEvents).values(
    insertedTerms.flatMap((term) =>
      (
        [
          ['academicTermStart', `Início da ${term.label}`, term.startDate],
          ['academicTermEnd', `Término da ${term.label}`, term.endDate],
        ] as const
      ).map(([sourceType, title, date]) => ({
        schoolId: school.id,
        title,
        category: 'important_date',
        startDate: date,
        endDate: date,
        audienceScope: 'school' as const,
        visibleToTeachers: true,
        visibleToGuardians: true,
        sourceType,
        sourceId: term.id,
        createdById: coordinator.id,
      })),
    ),
  );

  const schoolBreakStart = daysFromNow(125);
  const schoolCalendarEventDefs = [
    ...nationalHolidayDefs,
    {
      title: 'Recesso',
      description: 'Recesso escolar entre etapas.',
      category: 'recess',
      startDate: daysFromNow(-60),
      endDate: daysFromNow(-57),
    },
    {
      title: 'Sábado letivo',
      description: 'Reposição de aula letiva num sábado.',
      category: 'extra_school_day',
      startDate: nextSaturday(daysFromNow(-80)),
      endDate: nextSaturday(daysFromNow(-80)),
    },
    {
      title: 'Férias escolares',
      description: 'Recesso de fim do ciclo letivo atual.',
      category: 'school_break',
      startDate: schoolBreakStart,
      endDate: daysFromNow(140),
    },
  ];

  await db.insert(calendarEvents).values(
    schoolCalendarEventDefs.map((definition) => ({
      schoolId: school.id,
      title: definition.title,
      description: definition.description,
      category: definition.category,
      startDate: definition.startDate,
      endDate: definition.endDate,
      audienceScope: 'school' as const,
      visibleToTeachers: true,
      visibleToGuardians: true,
      sourceType: 'manual' as const,
      createdById: coordinator.id,
    })),
  );

  console.log('Criando comunicados e confirmações de leitura...');

  function guardiansForClassroom(classroomId: string): string[] {
    const studentIdsInClassroom = new Set(
      studentDefs
        .map((definition, index) => ({
          definition,
          id: insertedStudents[index].id,
        }))
        .filter(({ definition }) => definition.classroom.id === classroomId)
        .map(({ id }) => id),
    );
    return [
      ...new Set(
        guardianLinkRows
          .filter((link) => studentIdsInClassroom.has(link.studentId))
          .map((link) => link.guardianId),
      ),
    ];
  }
  const allGuardianIds = [
    ...new Set(guardianLinkRows.map((link) => link.guardianId)),
  ];

  const announcementDefs = [
    {
      title: `Bem-vindos ao ano letivo ${currentAcademicYear.year}`,
      body: 'Estamos muito felizes em iniciar mais um ano letivo! Em breve traremos novidades sobre o calendário de atividades.',
      authorId: coordinator.id,
      classroomId: null,
      requiresConfirmation: false,
      createdAt: daysFromNow(-178),
      confirmRatio: 0,
    },
    {
      title: 'Reunião de pais do 1º semestre',
      body: 'Convidamos as famílias para a reunião de pais e mestres, com apresentação do desenvolvimento pedagógico do semestre.',
      authorId: coordinator.id,
      classroomId: null,
      requiresConfirmation: true,
      createdAt: daysFromNow(-45),
      confirmRatio: 0.6,
    },
    {
      title: 'Passeio pedagógico — Jardim I',
      body: 'Na próxima semana, a turma do Jardim I fará uma visita ao parquinho municipal. Pedimos autorização das famílias.',
      authorId: teacher.id,
      classroomId: jardimI.id,
      requiresConfirmation: true,
      createdAt: daysFromNow(-20),
      confirmRatio: 0.5,
    },
    {
      title: 'Atividade de culinária',
      body: 'Faremos uma atividade de culinária pedagógica com a turma. Pedimos confirmação de ciência sobre possíveis alergias alimentares.',
      authorId: teacher.id,
      classroomId: jardimI.id,
      requiresConfirmation: true,
      createdAt: daysFromNow(-10),
      confirmRatio: 0.75,
    },
  ];

  const insertedAnnouncements = await db
    .insert(announcements)
    .values(
      announcementDefs.map((definition) => ({
        title: definition.title,
        body: definition.body,
        authorId: definition.authorId,
        requiresConfirmation: definition.requiresConfirmation,
        classroomId: definition.classroomId,
        schoolId: school.id,
        createdAt: definition.createdAt,
      })),
    )
    .returning();

  const readReceiptRows: (typeof readReceipts.$inferInsert)[] = [];
  insertedAnnouncements.forEach((announcement, index) => {
    const definition = announcementDefs[index];
    if (!definition.requiresConfirmation || definition.confirmRatio <= 0)
      return;
    const audience = definition.classroomId
      ? guardiansForClassroom(definition.classroomId)
      : allGuardianIds;
    const confirmedCount = Math.round(
      audience.length * definition.confirmRatio,
    );
    audience.slice(0, confirmedCount).forEach((guardianId) => {
      readReceiptRows.push({
        announcementId: announcement.id,
        guardianId,
        confirmedAt: daysFromNow(-1),
      });
    });
  });
  if (readReceiptRows.length > 0) {
    await db.insert(readReceipts).values(readReceiptRows);
  }

  console.log('Criando convites pendentes...');

  function generateInviteToken(): { rawToken: string; tokenHash: string } {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    return { rawToken, tokenHash };
  }

  const staffInviteToken = generateInviteToken();
  const guardianInviteToken = generateInviteToken();
  const pendingInviteStudent = studentByName.get('Isadora Farias')!;

  await db.insert(invites).values([
    {
      email: 'nova.professora@escola-piloto.dev',
      role: 'teacher',
      studentId: null,
      schoolId: school.id,
      tokenHash: staffInviteToken.tokenHash,
      invitedById: coordinator.id,
      status: 'pending',
      expiresAt: daysFromNow(7),
    },
    {
      email: null,
      role: 'guardian',
      studentId: pendingInviteStudent.id,
      schoolId: school.id,
      tokenHash: guardianInviteToken.tokenHash,
      invitedById: coordinator.id,
      status: 'pending',
      expiresAt: daysFromNow(7),
    },
  ]);

  console.log('Criando ciclos de relatório e entregas (nascem das Etapas)...');

  // O seed insere direto, mas com o mesmo vínculo e as mesmas datas que syncFromTerms geraria.
  const secondTerm = insertedTerms.find((term) => term.ordinal === 2)!;
  const thirdTerm = insertedTerms.find((term) => term.ordinal === 3)!;
  const activeAssignments = [{ classroomId: jardimI.id }];

  const [closedCycle] = await db
    .insert(reportCycles)
    .values({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      academicTermId: firstTerm.id,
      title: firstTerm.label,
      description: null,
      type: 'term',
      startDate: firstTerm.startDate,
      dueDate: firstTerm.endDate,
      status: 'closed',
      createdById: coordinator.id,
    })
    .returning();

  const [inProgressCycle] = await db
    .insert(reportCycles)
    .values({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      academicTermId: secondTerm.id,
      title: secondTerm.label,
      description: null,
      type: 'term',
      startDate: secondTerm.startDate,
      dueDate: secondTerm.endDate,
      status: 'open',
      createdById: coordinator.id,
    })
    .returning();

  const [upcomingCycle] = await db
    .insert(reportCycles)
    .values({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      academicTermId: thirdTerm.id,
      title: thirdTerm.label,
      description: null,
      type: 'term',
      startDate: thirdTerm.startDate,
      dueDate: thirdTerm.endDate,
      status: 'open',
      createdById: coordinator.id,
    })
    .returning();

  const submissionRows: (typeof reportSubmissions.$inferInsert)[] = [];
  for (const assignment of activeAssignments) {
    for (const type of REPORT_SUBMISSION_TYPES) {
      submissionRows.push({
        schoolId: school.id,
        reportCycleId: closedCycle.id,
        teacherId: teacher.id,
        classroomId: assignment.classroomId,
        type,
        status: 'approved',
        submittedAt: daysFromNow(-110),
        reviewedById: principal.id,
        reviewedAt: daysFromNow(-102),
      });
    }
  }
  for (const type of REPORT_SUBMISSION_TYPES) {
    const isDelivered = type !== 'conteudo';
    submissionRows.push({
      schoolId: school.id,
      reportCycleId: inProgressCycle.id,
      teacherId: teacher.id,
      classroomId: jardimI.id,
      type,
      status: isDelivered ? 'submitted' : 'pending',
      submittedAt: isDelivered ? daysFromNow(-3) : null,
    });
  }
  activeAssignments.forEach((assignment) => {
    for (const type of REPORT_SUBMISSION_TYPES) {
      submissionRows.push({
        schoolId: school.id,
        reportCycleId: upcomingCycle.id,
        teacherId: teacher.id,
        classroomId: assignment.classroomId,
        type,
        status: 'pending',
      });
    }
  });
  await db.insert(reportSubmissions).values(submissionRows);

  console.log('Criando notificações...');

  await db.insert(notifications).values([
    {
      schoolId: school.id,
      userId: teacher.id,
      type: 'report_cycle_created',
      title: 'Novo ciclo de relatório',
      body: `O ciclo "${upcomingCycle.title}" foi criado. Prazo de entrega: acompanhe na tela de Relatórios.`,
      entityType: 'reportCycle',
      entityId: upcomingCycle.id,
      readAt: null,
    },
    {
      schoolId: school.id,
      userId: teacher.id,
      type: 'report_submission_submitted',
      title: 'Entrega recebida',
      body: `Sua entrega da ${secondTerm.label} (Jardim I) foi recebida e está em análise.`,
      entityType: 'reportSubmission',
      entityId: null,
      readAt: daysFromNow(-2),
    },
  ]);

  console.log('Criando logs de auditoria e de erro (Suporte)...');

  await db.insert(auditLogs).values([
    {
      userId: coordinator.id,
      action: 'Student.create',
      affectedEntity: 'Student',
      entityId: insertedStudents[0].id,
      changeSummary: 'Aluno cadastrado.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-175),
    },
    {
      userId: coordinator.id,
      action: 'Classroom.create',
      affectedEntity: 'Classroom',
      entityId: jardimI.id,
      changeSummary: 'Turma cadastrada.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-178),
    },
    {
      userId: coordinator.id,
      action: 'GuardianLink.create',
      affectedEntity: 'GuardianLink',
      entityId: guardianLinkRows[0]?.studentId ?? insertedStudents[0].id,
      changeSummary: 'Vínculo responsável-aluno aprovado.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-170),
    },
    {
      userId: coordinator.id,
      action: 'AcademicYear.updateTerms',
      affectedEntity: 'AcademicYear',
      entityId: currentAcademicYear.id,
      changeSummary: 'Datas das etapas ajustadas.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-45),
    },
    {
      userId: coordinator.id,
      action: 'Announcement.create',
      affectedEntity: 'Announcement',
      entityId: insertedAnnouncements[2].id,
      changeSummary: 'Comunicado publicado.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-10),
    },
    {
      userId: coordinator.id,
      action: 'TeacherAssignment.create',
      affectedEntity: 'TeacherAssignment',
      entityId: jardimI.id,
      changeSummary: 'Professor atribuído à turma.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-179),
    },
  ]);

  await db.insert(errorLogs).values([
    {
      userId: teacher.id,
      requestId: randomBytes(8).toString('hex'),
      message: 'Falha ao vincular competência BNCC: registro não encontrado.',
      stackTrace:
        'NotFoundException: PedagogicalRecord not found\n    at PedagogicalRecordsService.linkCompetency',
      origin: 'PedagogicalRecordsService',
      severity: 'error',
      status: 'open',
      createdAt: daysFromNow(-3),
    },
    {
      userId: teacher.id,
      requestId: randomBytes(8).toString('hex'),
      message: 'Tentativa de reenvio de relatório após aprovação.',
      stackTrace: null,
      origin: 'ReportSubmissionsService',
      severity: 'warning',
      status: 'open',
      createdAt: daysFromNow(-1),
    },
    {
      userId: coordinator.id,
      requestId: randomBytes(8).toString('hex'),
      message:
        'Timeout ao calcular audiência de comunicado (escola com muitos alunos).',
      stackTrace:
        'TimeoutError: query exceeded 5000ms\n    at AnnouncementsService.computeAudienceGuardianIds',
      origin: 'AnnouncementsService',
      severity: 'error',
      status: 'closed',
      createdAt: daysFromNow(-20),
    },
    {
      userId: null,
      requestId: randomBytes(8).toString('hex'),
      message: 'Token de refresh expirado usado em sequência suspeita.',
      stackTrace: null,
      origin: 'AuthService',
      severity: 'critical',
      status: 'closed',
      createdAt: daysFromNow(-40),
    },
  ]);

  console.log('Seed concluído com sucesso.\n');

  console.log('=== Credenciais de demonstração ===');
  console.table([
    {
      papel: 'Diretor',
      email: 'diretor@escola-piloto.dev',
      senha: 'principal123',
    },
    {
      papel: 'Coordenador',
      email: 'coordenador@escola-piloto.dev',
      senha: 'coordinator123',
    },
    {
      papel: 'Pedagogo',
      email: 'pedagogo@escola-piloto.dev',
      senha: 'pedagogue123',
    },
    { papel: 'Suporte', email: 'suporte@plataforma.dev', senha: 'support123' },
    {
      papel: 'Professor (Jardim I)',
      email: 'professor@escola-piloto.dev',
      senha: 'teacher123',
    },
    {
      papel: 'Responsável (2 filhos: Sofia e Bernardo Andrade)',
      email: 'responsavel@escola-piloto.dev',
      senha: 'guardian123',
    },
    {
      papel: 'Responsável (demais alunos)',
      email: '<nome>.<sobrenome>@familia.dev',
      senha: 'guardian123',
    },
  ]);
  console.log(
    '\n=== Convites pendentes (para testar "Reenviar"/"Aceitar convite") ===',
  );
  console.table([
    {
      tipo: 'Professor',
      destinatario: 'nova.professora@escola-piloto.dev',
      token: staffInviteToken.rawToken,
    },
    {
      tipo: 'Responsável',
      destinatario: pendingInviteStudent.name,
      token: guardianInviteToken.rawToken,
    },
  ]);

  await client.end();
}

seed().catch((error: unknown) => {
  console.error('Falha ao executar seed:', error);
  process.exit(1);
});
