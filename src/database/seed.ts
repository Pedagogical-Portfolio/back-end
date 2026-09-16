import 'dotenv/config';
import { randomBytes, createHash } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import * as schema from './schema';
import { generateAcademicTerms } from '../common/utils/generate-academic-terms.util';
import { ASSESSMENT_ACTIONS_SEED } from './seed-data/assessment-actions.seed-data';
import {
  schools,
  users,
  academicYears,
  academicTerms,
  assessmentActions,
  classrooms,
  students,
  enrollments,
  guardianLinks,
  teacherAssignments,
  bnccCompetencies,
  educationNetworks,
  pedagogicalRecords,
  pedagogicalRecordCompetencies,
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

// Tudo abaixo é calculado a partir de "agora", não de datas fixas de 2026 —
// esta seed é pensada para ser rodada de novo pouco antes de uma
// demonstração (ex.: defesa de TCC) em qualquer data futura, e o ciclo
// letivo "atual", os registros recentes e os prazos vencidos/a vencer
// precisam continuar fazendo sentido nesse dia, não só em agosto de 2026.
const now = new Date();
function daysFromNow(offsetDays: number): Date {
  return new Date(now.getTime() + offsetDays * DAY_MS);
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
];

const INFORMATIVE_DESCRIPTIONS = [
  'Trouxe atestado médico justificando a falta da semana anterior.',
  'A família comunicou alteração no responsável autorizado a buscar a criança.',
  'Apresentou pequeno mal-estar após o almoço; família foi comunicada.',
  'Trouxe brinquedo de casa para compartilhar no dia da brincadeira livre.',
  'A família solicitou atenção especial durante o período de adaptação escolar.',
];

// Bootstrap de ambiente novo (seção 9.2): não existe endpoint público de
// auto-cadastro de Coordenador/Suporte — esses usuários só nascem aqui.
// Todos os dados abaixo são fictícios, nunca dados reais de criança
// (Riscos e Considerações Éticas, seção 10 da proposta).
async function seed() {
  // TRUNCATE CASCADE abaixo apaga TUDO antes de repovoar com dado
  // fictício — rodar isso contra produção não seria só "misturar dado de
  // teste", seria apagar dado real primeiro. Mesmo sinal (NODE_ENV) que
  // main.ts já usa pra desligar o Swagger em produção — precisa estar
  // setado no host de produção pra esta guarda funcionar (ver OPERATIONS.md).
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
  // Roda de novo a qualquer momento sem herdar lixo de sessões manuais de
  // teste anteriores — importante pra sempre poder voltar a um estado
  // conhecido pouco antes de uma demonstração ao vivo.
  await client`
    TRUNCATE TABLE
      education_networks, academic_terms, assessment_actions,
      assessment_entries,
      schools, users, academic_years, classrooms, students, enrollments,
      guardian_links, teacher_assignments, bncc_competencies,
      pedagogical_records, pedagogical_record_competencies, announcements,
      read_receipts, report_cycles, report_submissions, invites,
      audit_logs, error_logs, notifications
    RESTART IDENTITY CASCADE
  `;

  console.log('Criando rede de ensino, escola-piloto e usuários...');

  // Identidade institucional preenchida de propósito para a demonstração
  // exercitar o Cenário 2 da seção 8 (cabeçalho com logo/textos) — mas com
  // instituição FICTÍCIA: nada no código é específico de nenhuma
  // prefeitura real. A estrutura das linhas espelha a do documento oficial
  // de referência (marca, prefeitura, estado, secretaria, endereço).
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

  // Senhas de demonstração: os 5 e-mails/senhas abaixo são fixos de
  // propósito (testes e2e do backend dependem literalmente deles — ver
  // `backend/test/*.e2e-spec.ts`). Contas auxiliares de professor/
  // responsável reaproveitam a MESMA senha do papel (teacher123/
  // guardian123) pra não exigir decorar uma senha por pessoa numa
  // demonstração ao vivo.
  const [
    coordinatorPasswordHash,
    supportPasswordHash,
    principalPasswordHash,
    teacherPasswordHash,
    guardianPasswordHash,
  ] = await Promise.all([
    hash('coordinator123', SALT_ROUNDS),
    hash('support123', SALT_ROUNDS),
    hash('principal123', SALT_ROUNDS),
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

  console.log('Criando ciclos letivos...');

  // Ciclo anterior (encerrado) + ciclo atual, calculado a partir de "agora"
  // — garante que "hoje" sempre caia dentro do ciclo atual e que o selo
  // "Atual" (frontend) tenha, de fato, um ciclo encerrado ao lado pra
  // contrastar.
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

  // As 3 etapas do documento oficial. São divisão do calendário letivo
  // compartilhada por todas as turmas do ano (não por turma nem por aluno)
  // — mesma regra de AcademicYearsService.create(), para as duas nunca
  // divergirem.
  await db.insert(academicTerms).values(
    generateAcademicTerms(currentYearStart, currentYearEnd).map((term) => ({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      ...term,
    })),
  );

  // Instrumento de avaliação da rede — textos transcritos do documento
  // oficial (ver assessment-actions.seed-data.ts).
  await db.insert(assessmentActions).values(
    ASSESSMENT_ACTIONS_SEED.map((action, index) => ({
      networkId: network.id,
      experienceField: action.experienceField,
      text: action.text,
      displayOrder: index + 1,
    })),
  );

  console.log('Criando turmas...');

  const classroomNames = [
    'Berçário',
    'Maternal I',
    'Maternal II',
    'Jardim I',
    'Jardim II',
  ];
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
  const [bercario, maternalI, maternalII, jardimI, jardimII] =
    insertedClassrooms;

  console.log('Criando professores e atribuições...');

  const teacherDefs = [
    {
      name: 'Camila Rodrigues',
      email: 'professor@escola-piloto.dev',
      hash: teacherPasswordHash,
    },
    {
      name: 'Bruno Tavares',
      email: 'bruno.tavares@escola-piloto.dev',
      hash: teacherPasswordHash,
    },
    {
      name: 'Patrícia Nogueira',
      email: 'patricia.nogueira@escola-piloto.dev',
      hash: teacherPasswordHash,
    },
    {
      name: 'Eduardo Ramos',
      email: 'eduardo.ramos@escola-piloto.dev',
      hash: teacherPasswordHash,
    },
    // Sem turma atribuída de propósito — mostra o caso "professor ocioso"
    // na tela de Equipe (contagem de turmas = 0), não só o caso feliz.
    {
      name: 'Juliana Prado',
      email: 'juliana.prado@escola-piloto.dev',
      hash: teacherPasswordHash,
    },
  ];
  const insertedTeachers = await db
    .insert(users)
    .values(
      teacherDefs.map((teacher) => ({
        name: teacher.name,
        email: teacher.email,
        passwordHash: teacher.hash,
        role: 'teacher' as const,
        schoolId: school.id,
      })),
    )
    .returning();
  const [teacherCamila, teacherBruno, teacherPatricia, teacherEduardo] =
    insertedTeachers;

  await db.insert(teacherAssignments).values([
    {
      teacherId: teacherCamila.id,
      classroomId: jardimII.id,
      schoolId: school.id,
    },
    {
      teacherId: teacherBruno.id,
      classroomId: bercario.id,
      schoolId: school.id,
    },
    {
      teacherId: teacherPatricia.id,
      classroomId: maternalI.id,
      schoolId: school.id,
    },
    // Eduardo fica com 2 turmas de propósito — mostra o caso "professor
    // sobrecarregado" ao lado do "ocioso" (Juliana) na mesma tela.
    {
      teacherId: teacherEduardo.id,
      classroomId: maternalII.id,
      schoolId: school.id,
    },
    {
      teacherId: teacherEduardo.id,
      classroomId: jardimI.id,
      schoolId: school.id,
    },
  ]);

  console.log('Criando alunos e matrículas...');

  interface StudentDef {
    name: string;
    dateOfBirth: string;
    classroom: (typeof insertedClassrooms)[number];
    teacher: (typeof insertedTeachers)[number];
    consent: boolean;
  }

  const studentDefs: StudentDef[] = [
    {
      name: 'Bernardo Andrade',
      dateOfBirth: '2025-03-12',
      classroom: bercario,
      teacher: teacherBruno,
      consent: true,
    },
    {
      name: 'Isadora Farias',
      dateOfBirth: '2025-01-22',
      classroom: bercario,
      teacher: teacherBruno,
      consent: true,
    },
    {
      name: 'Théo Nascimento',
      dateOfBirth: '2024-11-08',
      classroom: bercario,
      teacher: teacherBruno,
      consent: false,
    },
    {
      name: 'Valentina Dias',
      dateOfBirth: '2025-02-17',
      classroom: bercario,
      teacher: teacherBruno,
      consent: true,
    },

    {
      name: 'Miguel Azevedo',
      dateOfBirth: '2023-06-04',
      classroom: maternalI,
      teacher: teacherPatricia,
      consent: true,
    },
    {
      name: 'Alice Barbosa',
      dateOfBirth: '2023-04-19',
      classroom: maternalI,
      teacher: teacherPatricia,
      consent: true,
    },
    {
      name: 'Davi Correia',
      dateOfBirth: '2023-08-30',
      classroom: maternalI,
      teacher: teacherPatricia,
      consent: true,
    },
    {
      name: 'Laura Pinto',
      dateOfBirth: '2023-05-11',
      classroom: maternalI,
      teacher: teacherPatricia,
      consent: false,
    },

    {
      name: 'Heitor Moraes',
      dateOfBirth: '2022-09-25',
      classroom: maternalII,
      teacher: teacherEduardo,
      consent: true,
    },
    {
      name: 'Manuela Vieira',
      dateOfBirth: '2022-07-14',
      classroom: maternalII,
      teacher: teacherEduardo,
      consent: true,
    },
    {
      name: 'Enzo Cardoso',
      dateOfBirth: '2022-10-02',
      classroom: maternalII,
      teacher: teacherEduardo,
      consent: true,
    },
    {
      name: 'Cecília Reis',
      dateOfBirth: '2022-12-19',
      classroom: maternalII,
      teacher: teacherEduardo,
      consent: true,
    },

    {
      name: 'Arthur Gonçalves',
      dateOfBirth: '2021-05-06',
      classroom: jardimI,
      teacher: teacherEduardo,
      consent: true,
    },
    {
      name: 'Helena Castro',
      dateOfBirth: '2021-03-28',
      classroom: jardimI,
      teacher: teacherEduardo,
      consent: true,
    },
    {
      name: 'Lorenzo Machado',
      dateOfBirth: '2021-09-09',
      classroom: jardimI,
      teacher: teacherEduardo,
      consent: false,
    },
    {
      name: 'Maria Clara Reis',
      dateOfBirth: '2021-01-31',
      classroom: jardimI,
      teacher: teacherEduardo,
      consent: true,
    },

    {
      name: 'Sofia Andrade',
      dateOfBirth: '2020-04-15',
      classroom: jardimII,
      teacher: teacherCamila,
      consent: true,
    },
    {
      name: 'Gabriel Carvalho',
      dateOfBirth: '2020-06-23',
      classroom: jardimII,
      teacher: teacherCamila,
      consent: true,
    },
    {
      name: 'Isabela Ribeiro',
      dateOfBirth: '2020-02-10',
      classroom: jardimII,
      teacher: teacherCamila,
      consent: true,
    },
    {
      name: 'Pedro Henrique Nunes',
      dateOfBirth: '2020-08-01',
      classroom: jardimII,
      teacher: teacherCamila,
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

  // Isadora (índice 1) é matrícula recente de propósito — aluna nova, sem
  // nenhum registro ainda (ver seção de registros pedagógicos abaixo).
  await db.insert(enrollments).values(
    insertedStudents.map((student, index) => ({
      studentId: student.id,
      classroomId: studentDefs[index].classroom.id,
      schoolId: school.id,
      startDate: index === 1 ? daysFromNow(-9) : currentYearStart,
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

  const otherGuardianDefs = [
    {
      name: 'Beatriz Farias',
      email: 'beatriz.farias@familia.dev',
      students: ['Isadora Farias'],
    },
    {
      name: 'Carlos Nascimento',
      email: 'carlos.nascimento@familia.dev',
      students: ['Théo Nascimento'],
    },
    {
      name: 'Renata Dias',
      email: 'renata.dias@familia.dev',
      students: ['Valentina Dias'],
    },
    {
      name: 'Patrícia Azevedo',
      email: 'patricia.azevedo@familia.dev',
      students: ['Miguel Azevedo'],
    },
    {
      name: 'Rafael Azevedo',
      email: 'rafael.azevedo@familia.dev',
      students: ['Miguel Azevedo'],
    },
    {
      name: 'Tatiane Barbosa',
      email: 'tatiane.barbosa@familia.dev',
      students: ['Alice Barbosa'],
    },
    {
      name: 'Marcelo Correia',
      email: 'marcelo.correia@familia.dev',
      students: ['Davi Correia'],
    },
    {
      name: 'Simone Pinto',
      email: 'simone.pinto@familia.dev',
      students: ['Laura Pinto'],
    },
    {
      name: 'Vanessa Moraes',
      email: 'vanessa.moraes@familia.dev',
      students: ['Heitor Moraes'],
    },
    {
      name: 'Alexandre Vieira',
      email: 'alexandre.vieira@familia.dev',
      students: ['Manuela Vieira'],
    },
    {
      name: 'Priscila Cardoso',
      email: 'priscila.cardoso@familia.dev',
      students: ['Enzo Cardoso'],
    },
    // Camila Reis é responsável por 2 irmãos em turmas diferentes.
    {
      name: 'Camila Reis',
      email: 'camila.reis@familia.dev',
      students: ['Cecília Reis', 'Maria Clara Reis'],
    },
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
      name: 'Fabiana Carvalho',
      email: 'fabiana.carvalho@familia.dev',
      students: ['Gabriel Carvalho'],
    },
    {
      name: 'Otávio Ribeiro',
      email: 'otavio.ribeiro@familia.dev',
      students: ['Isabela Ribeiro'],
    },
    {
      name: 'Cristiane Nunes',
      email: 'cristiane.nunes@familia.dev',
      students: ['Pedro Henrique Nunes'],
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
  // Marcos Andrade acompanha 2 filhos em turmas diferentes — ao entrar como
  // Responsável na demonstração, já aparece o seletor de mais de um filho.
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

  // Amostra representativa dos Campos de Experiência, não o codebook
  // oficial completo — suficiente para demonstração e testes do TCC.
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
  const competencyByCode = new Map(
    insertedCompetencies.map((item) => [item.code, item]),
  );
  const allCompetencies = insertedCompetencies;

  console.log('Criando registros pedagógicos e evolução BNCC...');

  interface RecordPlan {
    description: string;
    recordType: 'evaluative' | 'informative';
    recordedAt: Date;
    isDevelopmentMilestone: boolean;
    competencyCode: string | null;
    level: DevelopmentLevel | null;
  }

  // 3 "alunos-estrela", cada um com uma progressão real e visível de
  // exploring → developing → consolidated no mesmo Campo de Experiência —
  // é o que faz o Mapa de Crescimento (growth map) ter algo de fato
  // interessante pra mostrar numa demonstração, em vez de um único ponto.
  const starPlans = new Map<string, string>([
    ['Miguel Azevedo', 'EI-CG-01'],
    ['Arthur Gonçalves', 'EI-TS-01'],
    ['Sofia Andrade', 'EI-EF-01'],
  ]);
  // Alunos sem registro recente (ou nenhum) — popula o alerta "Alunos sem
  // registro" do dashboard com casos reais, incluindo um na turma "boa"
  // (Jardim II) pra mostrar que nem toda turma bem documentada está 100%.
  const staleStudents = new Set(['Théo Nascimento', 'Pedro Henrique Nunes']);
  const noRecordStudents = new Set(['Isadora Farias']);

  function buildRecordPlans(
    studentName: string,
    seedIndex: number,
  ): RecordPlan[] {
    if (noRecordStudents.has(studentName)) return [];

    const starCompetencyCode = starPlans.get(studentName);
    if (starCompetencyCode) {
      const field = competencyByCode.get(starCompetencyCode)!.experienceField;
      return [
        {
          description: `Primeiro contato com atividades de ${field.toLowerCase()}; ainda depende bastante da mediação do adulto.`,
          recordType: 'evaluative',
          recordedAt: daysFromNow(-150),
          isDevelopmentMilestone: false,
          competencyCode: starCompetencyCode,
          level: 'exploring',
        },
        {
          description: `Já inicia a atividade sozinho(a), mas ainda comete erros e pede ajuda em momentos-chave.`,
          recordType: 'evaluative',
          recordedAt: daysFromNow(-75),
          isDevelopmentMilestone: false,
          competencyCode: starCompetencyCode,
          level: 'developing',
        },
        {
          description: `Marco de desenvolvimento: realiza a atividade com autonomia completa, sem precisar de mediação do adulto.`,
          recordType: 'evaluative',
          recordedAt: daysFromNow(-14),
          isDevelopmentMilestone: true,
          competencyCode: starCompetencyCode,
          level: 'consolidated',
        },
        {
          description:
            EVALUATIVE_DESCRIPTIONS[seedIndex % EVALUATIVE_DESCRIPTIONS.length],
          recordType: 'evaluative',
          recordedAt: daysFromNow(-40),
          isDevelopmentMilestone: false,
          competencyCode:
            allCompetencies[(seedIndex + 2) % allCompetencies.length].code,
          level: LEVELS[(seedIndex + 1) % LEVELS.length],
        },
      ];
    }

    if (staleStudents.has(studentName)) {
      return [
        {
          description:
            EVALUATIVE_DESCRIPTIONS[seedIndex % EVALUATIVE_DESCRIPTIONS.length],
          recordType: 'evaluative',
          recordedAt: daysFromNow(-45),
          isDevelopmentMilestone: false,
          competencyCode:
            allCompetencies[seedIndex % allCompetencies.length].code,
          level: LEVELS[seedIndex % LEVELS.length],
        },
      ];
    }

    // Alunos "normais": 1 a 3 registros espalhados nos últimos ~2 meses,
    // alternando avaliativo/informativo e variando a competência — dá
    // volume e variedade pros gráficos de Métricas sem repetir sempre a
    // mesma combinação.
    const recordCount = 1 + (seedIndex % 3);
    const plans: RecordPlan[] = [];
    for (let i = 0; i < recordCount; i += 1) {
      const daysAgo = 8 + i * 18 + (seedIndex % 6);
      const isInformative = i === recordCount - 1 && seedIndex % 4 === 0;
      plans.push({
        description: isInformative
          ? INFORMATIVE_DESCRIPTIONS[
              (seedIndex + i) % INFORMATIVE_DESCRIPTIONS.length
            ]
          : EVALUATIVE_DESCRIPTIONS[
              (seedIndex + i) % EVALUATIVE_DESCRIPTIONS.length
            ],
        recordType: isInformative ? 'informative' : 'evaluative',
        recordedAt: daysFromNow(-daysAgo),
        isDevelopmentMilestone: false,
        competencyCode: isInformative
          ? null
          : allCompetencies[(seedIndex + i) % allCompetencies.length].code,
        level: isInformative ? null : LEVELS[(seedIndex + i) % LEVELS.length],
      });
    }
    return plans;
  }

  const recordInsertValues: (typeof pedagogicalRecords.$inferInsert)[] = [];
  const recordCompetencyPlan: {
    competencyCode: string;
    level: DevelopmentLevel;
  }[] = [];
  const recordOwnerIndex: number[] = [];

  studentDefs.forEach((definition, index) => {
    const student = insertedStudents[index];
    const plans = buildRecordPlans(definition.name, index);
    for (const plan of plans) {
      recordInsertValues.push({
        description: plan.description,
        recordType: plan.recordType,
        studentId: student.id,
        teacherId: definition.teacher.id,
        schoolId: school.id,
        isDevelopmentMilestone: plan.isDevelopmentMilestone,
        recordedAt: plan.recordedAt,
      });
      if (plan.competencyCode && plan.level) {
        recordOwnerIndex.push(recordInsertValues.length - 1);
        recordCompetencyPlan.push({
          competencyCode: plan.competencyCode,
          level: plan.level,
        });
      } else {
        recordOwnerIndex.push(-1);
      }
    }
  });

  const insertedRecords =
    recordInsertValues.length > 0
      ? await db
          .insert(pedagogicalRecords)
          .values(recordInsertValues)
          .returning()
      : [];

  // recordOwnerIndex[i] === -1 marca registro sem vínculo BNCC (informativo).
  const competencyLinkRows: (typeof pedagogicalRecordCompetencies.$inferInsert)[] =
    [];
  let planPointer = 0;
  insertedRecords.forEach((record, index) => {
    if (recordOwnerIndex[index] === -1) return;
    const plan = recordCompetencyPlan[planPointer];
    planPointer += 1;
    const competency = competencyByCode.get(plan.competencyCode);
    if (!competency) return;
    competencyLinkRows.push({
      pedagogicalRecordId: record.id,
      bnccCompetencyId: competency.id,
      developmentLevel: plan.level,
    });
  });
  if (competencyLinkRows.length > 0) {
    await db.insert(pedagogicalRecordCompetencies).values(competencyLinkRows);
  }

  console.log('Criando comunicados e confirmações de leitura...');

  const allGuardianLinks = guardianLinkRows;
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
        allGuardianLinks
          .filter((link) => studentIdsInClassroom.has(link.studentId))
          .map((link) => link.guardianId),
      ),
    ];
  }
  const allGuardianIds = [
    ...new Set(allGuardianLinks.map((link) => link.guardianId)),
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
      title: 'Passeio pedagógico — Berçário',
      body: 'Na próxima semana, a turma do Berçário fará uma visita ao parquinho municipal. Pedimos autorização das famílias.',
      authorId: teacherBruno.id,
      classroomId: bercario.id,
      requiresConfirmation: true,
      createdAt: daysFromNow(-20),
      confirmRatio: 0.25,
    },
    {
      title: 'Atividade de culinária — Jardim II',
      body: 'Faremos uma atividade de culinária pedagógica com a turma. Pedimos confirmação de ciência sobre possíveis alergias alimentares.',
      authorId: teacherCamila.id,
      classroomId: jardimII.id,
      requiresConfirmation: true,
      createdAt: daysFromNow(-10),
      confirmRatio: 0.75,
    },
    {
      title: 'Comunicado sobre uniforme',
      body: 'A partir do próximo mês, o uso do uniforme completo (incluindo tênis) passa a ser obrigatório nos dias de educação física.',
      authorId: coordinator.id,
      classroomId: null,
      requiresConfirmation: false,
      createdAt: daysFromNow(-5),
      confirmRatio: 0,
    },
    {
      title: 'Reforço na leitura — Jardim I',
      body: 'Iniciamos um projeto de incentivo à leitura em casa. Pedimos que as famílias confirmem ciência do material enviado.',
      authorId: teacherEduardo.id,
      classroomId: jardimI.id,
      requiresConfirmation: true,
      createdAt: daysFromNow(-2),
      confirmRatio: 0.1,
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
  const pendingInviteStudent = studentByName.get('Isabela Ribeiro')!;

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

  console.log('Criando ciclos de relatório e entregas...');

  const activeAssignments = [
    { teacherId: teacherCamila.id, classroomId: jardimII.id },
    { teacherId: teacherBruno.id, classroomId: bercario.id },
    { teacherId: teacherPatricia.id, classroomId: maternalI.id },
    { teacherId: teacherEduardo.id, classroomId: maternalII.id },
    { teacherId: teacherEduardo.id, classroomId: jardimI.id },
  ];

  const [closedCycle] = await db
    .insert(reportCycles)
    .values({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      title: '1º Bimestre',
      description: 'Relatório de acompanhamento do primeiro bimestre letivo.',
      type: 'bimonthly',
      startDate: currentYearStart,
      dueDate: daysFromNow(-100),
      status: 'closed',
      createdById: principal.id,
    })
    .returning();

  const [overdueCycle] = await db
    .insert(reportCycles)
    .values({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      title: '2º Bimestre',
      description: 'Relatório de acompanhamento do segundo bimestre letivo.',
      type: 'bimonthly',
      startDate: daysFromNow(-45),
      dueDate: daysFromNow(-7),
      status: 'open',
      createdById: principal.id,
    })
    .returning();

  const [upcomingCycle] = await db
    .insert(reportCycles)
    .values({
      schoolId: school.id,
      academicYearId: currentAcademicYear.id,
      title: '3º Bimestre',
      description: 'Relatório de acompanhamento do terceiro bimestre letivo.',
      type: 'bimonthly',
      startDate: daysFromNow(-5),
      dueDate: daysFromNow(40),
      status: 'open',
      createdById: principal.id,
    })
    .returning();

  const submissionRows: (typeof reportSubmissions.$inferInsert)[] = [];
  activeAssignments.forEach((assignment) => {
    submissionRows.push({
      schoolId: school.id,
      reportCycleId: closedCycle.id,
      teacherId: assignment.teacherId,
      classroomId: assignment.classroomId,
      status: 'approved',
      submittedAt: daysFromNow(-110),
      reviewedById: principal.id,
      reviewedAt: daysFromNow(-102),
    });
  });
  activeAssignments.forEach((assignment, index) => {
    // Mistura proposital: 2 entregues em dia, 1 em análise, 2 pendentes e
    // já vencidos ("atrasado" é derivado na leitura, não persistido).
    if (index < 2) {
      submissionRows.push({
        schoolId: school.id,
        reportCycleId: overdueCycle.id,
        teacherId: assignment.teacherId,
        classroomId: assignment.classroomId,
        status: 'approved',
        submittedAt: daysFromNow(-12),
        reviewedById: principal.id,
        reviewedAt: daysFromNow(-9),
      });
    } else if (index === 2) {
      submissionRows.push({
        schoolId: school.id,
        reportCycleId: overdueCycle.id,
        teacherId: assignment.teacherId,
        classroomId: assignment.classroomId,
        status: 'submitted',
        submittedAt: daysFromNow(-3),
      });
    } else {
      submissionRows.push({
        schoolId: school.id,
        reportCycleId: overdueCycle.id,
        teacherId: assignment.teacherId,
        classroomId: assignment.classroomId,
        status: 'pending',
      });
    }
  });
  activeAssignments.forEach((assignment) => {
    // Ciclo recém-aberto: ninguém entregou ainda, e o prazo nem venceu.
    submissionRows.push({
      schoolId: school.id,
      reportCycleId: upcomingCycle.id,
      teacherId: assignment.teacherId,
      classroomId: assignment.classroomId,
      status: 'pending',
    });
  });
  await db.insert(reportSubmissions).values(submissionRows);

  console.log('Criando notificações...');

  await db.insert(notifications).values([
    {
      schoolId: school.id,
      userId: teacherCamila.id,
      type: 'report_cycle_created',
      title: 'Novo ciclo de relatório',
      body: `O ciclo "${upcomingCycle.title}" foi criado. Prazo de entrega: acompanhe na tela de Relatórios.`,
      entityType: 'reportCycle',
      entityId: upcomingCycle.id,
      readAt: daysFromNow(-4),
    },
    {
      schoolId: school.id,
      userId: teacherEduardo.id,
      type: 'report_cycle_created',
      title: 'Novo ciclo de relatório',
      body: `O ciclo "${upcomingCycle.title}" foi criado. Prazo de entrega: acompanhe na tela de Relatórios.`,
      entityType: 'reportCycle',
      entityId: upcomingCycle.id,
      readAt: null,
    },
    {
      schoolId: school.id,
      userId: teacherBruno.id,
      type: 'report_cycle_created',
      title: 'Novo ciclo de relatório',
      body: `O ciclo "${overdueCycle.title}" está com prazo vencido. Regularize sua entrega o quanto antes.`,
      entityType: 'reportCycle',
      entityId: overdueCycle.id,
      readAt: null,
    },
    {
      schoolId: school.id,
      userId: teacherPatricia.id,
      type: 'report_submission_submitted',
      title: 'Entrega recebida',
      body: 'Sua entrega do 2º Bimestre foi recebida e está em análise.',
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
      entityId: jardimII.id,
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
      userId: principal.id,
      action: 'ReportCycle.create',
      affectedEntity: 'ReportCycle',
      entityId: overdueCycle.id,
      changeSummary: 'Ciclo de relatório criado.',
      requestId: randomBytes(8).toString('hex'),
      createdAt: daysFromNow(-45),
    },
    {
      userId: coordinator.id,
      action: 'Announcement.create',
      affectedEntity: 'Announcement',
      entityId: insertedAnnouncements[3].id,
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
      userId: teacherCamila.id,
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
      userId: teacherPatricia.id,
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
      papel: 'Coordenador',
      email: 'coordenador@escola-piloto.dev',
      senha: 'coordinator123',
    },
    {
      papel: 'Diretor',
      email: 'diretor@escola-piloto.dev',
      senha: 'principal123',
    },
    { papel: 'Suporte', email: 'suporte@plataforma.dev', senha: 'support123' },
    {
      papel: 'Professor (turma Jardim II)',
      email: 'professor@escola-piloto.dev',
      senha: 'teacher123',
    },
    {
      papel: 'Professor (demais)',
      email: '<nome>.<sobrenome>@escola-piloto.dev',
      senha: 'teacher123',
    },
    {
      papel: 'Responsável (2 filhos)',
      email: 'responsavel@escola-piloto.dev',
      senha: 'guardian123',
    },
    {
      papel: 'Responsável (demais)',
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
