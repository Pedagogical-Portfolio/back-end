import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const TEACHER_EMAIL = 'professor@escola-piloto.dev';
const TEACHER_PASSWORD = 'teacher123';
const EXPERIENCE_FIELD = 'O eu, o outro e o nós';

interface DataBody<T> {
  data: T;
}

interface ClassContentData {
  id: string;
  highlightedStudentIds: string[];
}

interface StudentData {
  id: string;
}

// O destaque é gravado numa tabela filha: precisa enxergar o conteúdo ainda não confirmado da mesma requisição.
describe('Class content highlights (e2e)', () => {
  let app: INestApplication<App>;
  let auth: { Authorization: string };
  let classroomId: string;
  let students: StudentData[];
  const today = new Date().toISOString().slice(0, 10);

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: TEACHER_EMAIL, password: TEACHER_PASSWORD })
      .expect(201);
    auth = {
      Authorization: `Bearer ${(login.body as DataBody<{ accessToken: string }>).data.accessToken}`,
    };

    // Outras suítes movem alunos entre turmas: usa a primeira turma do professor com ao menos 2 alunos.
    const classrooms = (
      (
        await request(app.getHttpServer())
          .get('/my-classrooms')
          .set(auth)
          .expect(200)
      ).body as DataBody<{ id: string }[]>
    ).data;
    for (const classroom of classrooms) {
      const roster = (
        (
          await request(app.getHttpServer())
            .get(`/my-classrooms/${classroom.id}/students`)
            .set(auth)
            .expect(200)
        ).body as DataBody<StudentData[]>
      ).data;
      if (roster.length >= 2) {
        classroomId = classroom.id;
        students = roster;
        break;
      }
    }
    if (!classroomId) {
      throw new Error('Nenhuma turma do professor tem 2 alunos para o teste.');
    }
  });

  afterAll(async () => {
    await app.close();
  });

  const create = (highlightedStudentIds?: string[]) =>
    request(app.getHttpServer())
      .post('/class-contents')
      .set(auth)
      .send({
        classroomId,
        date: today,
        text: 'Roda de conversa e pintura com os dedos.',
        experienceFields: [EXPERIENCE_FIELD],
        ...(highlightedStudentIds && { highlightedStudentIds }),
      });

  it('saves a content entry without any highlighted student', async () => {
    const response = await create().expect(201);

    expect(
      (response.body as DataBody<ClassContentData>).data.highlightedStudentIds,
    ).toEqual([]);
  });

  it('saves a content entry with highlighted students and lists them back', async () => {
    const highlighted = students.slice(0, 2).map((student) => student.id);

    const response = await create(highlighted).expect(201);
    const created = (response.body as DataBody<ClassContentData>).data;
    expect([...created.highlightedStudentIds].sort()).toEqual(
      [...highlighted].sort(),
    );

    const listed = await request(app.getHttpServer())
      .get('/class-contents')
      .query({ classroomId, from: today, to: today })
      .set(auth)
      .expect(200);
    const entry = (listed.body as DataBody<ClassContentData[]>).data.find(
      (item) => item.id === created.id,
    );
    expect([...(entry?.highlightedStudentIds ?? [])].sort()).toEqual(
      [...highlighted].sort(),
    );
  });

  it('replaces and clears the highlighted students when the entry is edited', async () => {
    const created = (
      (await create([students[0].id]).expect(201))
        .body as DataBody<ClassContentData>
    ).data;

    const replaced = await request(app.getHttpServer())
      .patch(`/class-contents/${created.id}`)
      .set(auth)
      .send({ highlightedStudentIds: [students[1].id] })
      .expect(200);
    expect(
      (replaced.body as DataBody<ClassContentData>).data.highlightedStudentIds,
    ).toEqual([students[1].id]);

    const cleared = await request(app.getHttpServer())
      .patch(`/class-contents/${created.id}`)
      .set(auth)
      .send({ highlightedStudentIds: [] })
      .expect(200);
    expect(
      (cleared.body as DataBody<ClassContentData>).data.highlightedStudentIds,
    ).toEqual([]);
  });
});
