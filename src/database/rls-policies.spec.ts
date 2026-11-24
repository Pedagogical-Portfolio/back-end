import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';

class RollbackFixture extends Error {}
class RollbackProfile extends Error {}

type Profile = {
  userId: string;
  role: 'coordinator' | 'teacher' | 'guardian' | 'support';
  schoolId: string | null;
};

type Fixture = {
  schoolA: string;
  schoolB: string;
  classroomA1: string;
  classroomA2: string;
  classroomB1: string;
  studentA1: string;
  studentA2: string;
  studentB1: string;
  recordA1: string;
  recordA2: string;
  recordB1: string;
  coordinatorA: Profile;
  coordinatorB: Profile;
  teacherA1: Profile;
  teacherA2: Profile;
  guardianA1: Profile;
  otherGuardian: Profile;
  support: Profile;
};

describe('Row Level Security policies (integration)', () => {
  let client: postgres.Sql;

  beforeAll(() => {
    client = postgres(process.env.DATABASE_URL!, {
      max: 1,
      onnotice: () => {},
    });
  });

  afterAll(async () => {
    await client.end();
  });

  async function withFixture(
    work: (
      transaction: postgres.TransactionSql,
      fixture: Fixture,
    ) => Promise<void>,
  ): Promise<void> {
    await client
      .begin(async (transaction) => {
        await work(transaction, await createFixture(transaction));
        throw new RollbackFixture();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackFixture)) throw error;
      });
  }

  async function asProfile<T>(
    transaction: postgres.TransactionSql,
    profile: Profile | null,
    query: (sql: postgres.TransactionSql) => Promise<T>,
  ): Promise<T> {
    let result: T | undefined;
    await transaction
      .savepoint(async (savepoint) => {
        await savepoint`set local role app_rls`;
        if (profile) {
          await savepoint`
            select
              set_config('app.user_id', ${profile.userId}, true),
              set_config('app.role', ${profile.role}, true),
              set_config('app.school_id', ${profile.schoolId ?? ''}, true)
          `;
        }
        result = await query(savepoint);
        throw new RollbackProfile();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackProfile)) throw error;
      });
    return result as T;
  }

  async function idsOf(
    sql: postgres.TransactionSql,
    table: 'students' | 'pedagogical_records' | 'schools' | 'classrooms',
  ): Promise<string[]> {
    const rows = await sql<{ id: string }[]>`
      select id from ${sql(table)} order by id
    `;
    return rows.map((row) => row.id);
  }

  function sorted(...ids: string[]): string[] {
    return [...ids].sort();
  }

  async function rejectsWithRls(work: Promise<unknown>): Promise<void> {
    await expect(work).rejects.toThrow(/row-level security/);
  }

  it('limits a coordinator to their own school, even without a school filter in the query', async () => {
    await withFixture(async (transaction, fixture) => {
      const visible = await asProfile(
        transaction,
        fixture.coordinatorA,
        async (sql) => ({
          students: await idsOf(sql, 'students'),
          records: await idsOf(sql, 'pedagogical_records'),
          schools: await idsOf(sql, 'schools'),
        }),
      );

      expect(visible.students).toEqual(
        sorted(fixture.studentA1, fixture.studentA2),
      );
      expect(visible.records).toEqual(
        sorted(fixture.recordA1, fixture.recordA2),
      );
      expect(visible.schools).toEqual([fixture.schoolA]);

      const fromSchoolB = await asProfile(
        transaction,
        fixture.coordinatorB,
        (sql) => idsOf(sql, 'students'),
      );
      expect(fromSchoolB).toEqual([fixture.studentB1]);
    });
  });

  it('blocks a coordinator from writing into another school', async () => {
    await withFixture(async (transaction, fixture) => {
      await asProfile(transaction, fixture.coordinatorA, async (sql) => {
        await rejectsWithRls(sql`
          insert into students (name, date_of_birth, school_id, network_id)
          select 'Intruso', '2020-01-01', ${fixture.schoolB}, network_id
          from schools where id = ${fixture.schoolA}
        `);
      });

      const updated = await asProfile(
        transaction,
        fixture.coordinatorA,
        (sql) => sql`
          update students set name = 'Alterado' where id = ${fixture.studentB1}
        `,
      );
      expect(updated.count).toBe(0);

      const moved = await asProfile(
        transaction,
        fixture.coordinatorA,
        async (sql) => {
          await rejectsWithRls(sql`
            update students set school_id = ${fixture.schoolB}
            where id = ${fixture.studentA1}
          `);
          return true;
        },
      );
      expect(moved).toBe(true);
    });
  });

  it('limits a teacher to students of classrooms with an active assignment', async () => {
    await withFixture(async (transaction, fixture) => {
      const visible = await asProfile(
        transaction,
        fixture.teacherA1,
        async (sql) => ({
          students: await idsOf(sql, 'students'),
          records: await idsOf(sql, 'pedagogical_records'),
          classrooms: await idsOf(sql, 'classrooms'),
          enrollments: (
            await sql<{ classroom_id: string }[]>`
              select classroom_id from enrollments
            `
          ).map((row) => row.classroom_id),
        }),
      );

      expect(visible.students).toEqual([fixture.studentA1]);
      expect(visible.records).toEqual([fixture.recordA1]);
      expect(visible.enrollments).toEqual([fixture.classroomA1]);
      // Turmas são dado da escola, não do aluno.
      expect(visible.classrooms).toEqual(
        sorted(fixture.classroomA1, fixture.classroomA2),
      );
    });
  });

  it('keeps the contact phone inside the same scope as the rest of the student', async () => {
    await withFixture(async (transaction, fixture) => {
      await transaction`
        update students set contact_phone = '(31) 98765-4321'
        where id in (${fixture.studentA1}, ${fixture.studentB1})
      `;
      const studentsWithPhoneFor = (profile: Profile) =>
        asProfile(transaction, profile, async (sql) => {
          const rows = await sql<{ id: string }[]>`
            select id from students where contact_phone is not null
          `;
          return rows.map((row) => row.id).sort();
        });

      expect(await studentsWithPhoneFor(fixture.coordinatorA)).toEqual([
        fixture.studentA1,
      ]);
      expect(await studentsWithPhoneFor(fixture.coordinatorB)).toEqual([
        fixture.studentB1,
      ]);
      expect(await studentsWithPhoneFor(fixture.teacherA1)).toEqual([
        fixture.studentA1,
      ]);
      expect(await studentsWithPhoneFor(fixture.teacherA2)).toEqual([]);
      expect(await studentsWithPhoneFor(fixture.guardianA1)).toEqual([
        fixture.studentA1,
      ]);
      expect(await studentsWithPhoneFor(fixture.otherGuardian)).toEqual([]);
      expect(await studentsWithPhoneFor(fixture.support)).toEqual(
        sorted(fixture.studentA1, fixture.studentB1),
      );
    });
  });

  it('limits attendance alerts to the school and, for a teacher, to the classrooms with an active assignment', async () => {
    await withFixture(async (transaction, fixture) => {
      const insertAlert = async (
        schoolId: string,
        classroomId: string,
        studentId: string,
      ) => {
        const [term] = await transaction<{ id: string }[]>`
          insert into academic_terms
            (school_id, academic_year_id, ordinal, label, start_date, end_date)
          select ${schoolId}, academic_year_id, 1, '1ª Etapa', '2099-02-01', '2099-05-01'
          from classrooms where id = ${classroomId}
          returning id
        `;
        const [alert] = await transaction<{ id: string }[]>`
          insert into attendance_alerts
            (school_id, classroom_id, student_id, academic_term_id, type,
             absence_count, anchor_date, last_absence_date)
          values (${schoolId}, ${classroomId}, ${studentId}, ${term.id},
                  'consecutive_absences', 5, '2099-03-02', '2099-03-06')
          returning id
        `;
        return alert.id;
      };
      const alertA1 = await insertAlert(
        fixture.schoolA,
        fixture.classroomA1,
        fixture.studentA1,
      );
      const alertA2 = await insertAlert(
        fixture.schoolA,
        fixture.classroomA2,
        fixture.studentA2,
      );
      const alertB1 = await insertAlert(
        fixture.schoolB,
        fixture.classroomB1,
        fixture.studentB1,
      );
      const visibleTo = (profile: Profile) =>
        asProfile(transaction, profile, async (sql) => {
          const rows = await sql<
            { id: string }[]
          >`select id from attendance_alerts`;
          return rows.map((row) => row.id).sort();
        });

      expect(await visibleTo(fixture.coordinatorA)).toEqual(
        sorted(alertA1, alertA2),
      );
      expect(await visibleTo(fixture.coordinatorB)).toEqual([alertB1]);
      expect(await visibleTo(fixture.teacherA1)).toEqual([alertA1]);
      expect(await visibleTo(fixture.teacherA2)).toEqual([alertA2]);
      expect(await visibleTo(fixture.guardianA1)).toEqual([]);
      expect(await visibleTo(fixture.support)).toEqual(
        sorted(alertA1, alertA2, alertB1),
      );

      // Escrita: nem em alerta de outra escola, nem criando alerta em turma de outro professor.
      const updatedInOtherSchool = await asProfile(
        transaction,
        fixture.coordinatorA,
        (sql) => sql`
          update attendance_alerts set status = 'resolved' where id = ${alertB1}
        `,
      );
      expect(updatedInOtherSchool.count).toBe(0);

      await asProfile(transaction, fixture.teacherA1, async (sql) => {
        await rejectsWithRls(sql`
          insert into attendance_alerts
            (school_id, classroom_id, student_id, academic_term_id, type,
             absence_count, anchor_date, last_absence_date)
          select school_id, ${fixture.classroomA2}, student_id, academic_term_id,
                 'term_absences', 10, '2099-02-01', '2099-03-06'
          from attendance_alerts where id = ${alertA1}
        `);
      });
    });
  });

  it('blocks a teacher from writing records for a student outside their classrooms', async () => {
    await withFixture(async (transaction, fixture) => {
      await asProfile(transaction, fixture.teacherA1, async (sql) => {
        await rejectsWithRls(sql`
          insert into pedagogical_records
            (description, record_type, student_id, teacher_id, school_id)
          values
            ('Fora da turma', 'informative', ${fixture.studentA2},
             ${fixture.teacherA1.userId}, ${fixture.schoolA})
        `);
      });

      const updated = await asProfile(
        transaction,
        fixture.teacherA1,
        (sql) => sql`
          update pedagogical_records set description = 'Alterado'
          where id = ${fixture.recordA2}
        `,
      );
      expect(updated.count).toBe(0);
    });
  });

  it('keeps a teacher own records visible after the student leaves the classroom', async () => {
    await withFixture(async (transaction, fixture) => {
      await transaction`
        update enrollments set status = 'inactive'
        where student_id = ${fixture.studentA1}
      `;

      const visible = await asProfile(
        transaction,
        fixture.teacherA1,
        async (sql) => ({
          students: await idsOf(sql, 'students'),
          records: await idsOf(sql, 'pedagogical_records'),
        }),
      );

      expect(visible.students).toEqual([]);
      expect(visible.records).toEqual([fixture.recordA1]);
    });
  });

  it('limits a guardian to their linked children and the school of those children', async () => {
    await withFixture(async (transaction, fixture) => {
      const visible = await asProfile(
        transaction,
        fixture.guardianA1,
        async (sql) => ({
          students: await idsOf(sql, 'students'),
          records: await idsOf(sql, 'pedagogical_records'),
          schools: await idsOf(sql, 'schools'),
          guardians: (
            await sql<{ id: string }[]>`
              select id from users where role = 'guardian'
            `
          ).map((row) => row.id),
        }),
      );

      expect(visible.students).toEqual([fixture.studentA1]);
      expect(visible.records).toEqual([fixture.recordA1]);
      expect(visible.schools).toEqual([fixture.schoolA]);
      expect(visible.guardians).toEqual([fixture.guardianA1.userId]);

      await asProfile(transaction, fixture.guardianA1, async (sql) => {
        await rejectsWithRls(sql`
          insert into pedagogical_records
            (description, record_type, student_id, teacher_id, school_id)
          values
            ('Responsável não escreve', 'informative', ${fixture.studentA1},
             ${fixture.guardianA1.userId}, ${fixture.schoolA})
        `);
      });
    });
  });

  it('shows nothing to a guardian without an approved link', async () => {
    await withFixture(async (transaction, fixture) => {
      const visible = await asProfile(
        transaction,
        fixture.otherGuardian,
        async (sql) => ({
          students: await idsOf(sql, 'students'),
          schools: await idsOf(sql, 'schools'),
        }),
      );

      expect(visible.students).toEqual([]);
      expect(visible.schools).toEqual([]);
    });
  });

  it('gives support full access across schools', async () => {
    await withFixture(async (transaction, fixture) => {
      const visible = await asProfile(
        transaction,
        fixture.support,
        async (sql) => {
          const updated = await sql`
            update students set name = 'Corrigido pelo suporte'
            where id = ${fixture.studentB1}
          `;
          return {
            students: await idsOf(sql, 'students'),
            updated: updated.count,
          };
        },
      );

      expect(visible.students).toEqual(
        expect.arrayContaining([
          fixture.studentA1,
          fixture.studentA2,
          fixture.studentB1,
        ]),
      );
      expect(visible.updated).toBe(1);
    });
  });

  it('keeps failed-login records out of reach, except for unlocking the accounts of the own school', async () => {
    await withFixture(async (transaction, fixture) => {
      const emailOf = async (profile: Profile) => {
        const [user] = await transaction<{ email: string }[]>`
          select email from users where id = ${profile.userId}
        `;
        return user.email.toLowerCase();
      };
      const teacherOfA = await emailOf(fixture.teacherA1);
      const coordinatorOfB = await emailOf(fixture.coordinatorB);
      const seededEmails = [teacherOfA, coordinatorOfB, 'ninguem@example.com'];
      for (const email of seededEmails) {
        await transaction`
          insert into login_attempts (email, failed_count, locked_until, last_failed_at)
          values (${email}, 5, '2099-01-01', '2098-12-31')
        `;
      }
      // Só as linhas deste teste: outros testes (e2e, interface) deixam tentativas no mesmo banco.
      const countFor = (profile: Profile) =>
        asProfile(transaction, profile, async (sql) => {
          const [row] = await sql<{ total: number }[]>`
            select count(*)::int as total from login_attempts
            where email in ${sql(seededEmails)}
          `;
          return row.total;
        });
      // Quantas linhas a função apagou (o asProfile desfaz a escrita ao final, então o número é a prova).
      const unlock = (profile: Profile, email: string) =>
        asProfile(transaction, profile, async (sql) => {
          const [row] = await sql<{ removed: number }[]>`
            select unlock_login_attempts(${email}) as removed
          `;
          return row.removed;
        });

      // Ninguém lê nem apaga o contador direto: nem a equipe da escola, nem o professor, nem o responsável.
      for (const profile of [
        fixture.coordinatorA,
        fixture.teacherA1,
        fixture.guardianA1,
      ]) {
        expect(await countFor(profile)).toBe(0);
      }
      expect(await countFor(fixture.support)).toBe(3);
      const directDelete = await asProfile(
        transaction,
        fixture.coordinatorA,
        (sql) => sql`delete from login_attempts`,
      );
      expect(directDelete.count).toBe(0);
      await asProfile(transaction, fixture.coordinatorA, async (sql) => {
        await rejectsWithRls(sql`
          insert into login_attempts (email, failed_count, last_failed_at)
          values ('novo@example.com', 1, '2098-12-31')
        `);
      });

      // O desbloqueio é só pela função: e-mail de outra escola, inexistente, ou de quem não é Coordenador, não apaga.
      expect(await unlock(fixture.coordinatorA, coordinatorOfB)).toBe(0);
      expect(await unlock(fixture.coordinatorA, 'ninguem@example.com')).toBe(0);
      expect(await unlock(fixture.teacherA1, teacherOfA)).toBe(0);
      expect(await unlock(fixture.guardianA1, teacherOfA)).toBe(0);

      // Do Coordenador, a conta da própria escola (a caixa do e-mail não importa); o Suporte, qualquer uma.
      expect(await unlock(fixture.coordinatorA, teacherOfA.toUpperCase())).toBe(
        1,
      );
      expect(await unlock(fixture.support, coordinatorOfB)).toBe(1);
      expect(await unlock(fixture.support, 'ninguem@example.com')).toBe(1);
    });
  });

  it('shows nothing when the request context is missing', async () => {
    await withFixture(async (transaction) => {
      const visible = await asProfile(transaction, null, async (sql) => ({
        students: await idsOf(sql, 'students'),
        schools: await idsOf(sql, 'schools'),
      }));

      expect(visible.students).toEqual([]);
      expect(visible.schools).toEqual([]);
    });
  });
});

async function createFixture(sql: postgres.TransactionSql): Promise<Fixture> {
  const suffix = randomUUID().slice(0, 8);
  const [network] = await sql<{ id: string }[]>`
    insert into education_networks (name) values ('Rede RLS policies') returning id
  `;

  async function insertSchool(name: string, cnpj: string): Promise<string> {
    const [school] = await sql<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values (${name}, ${cnpj}, ${network.id}) returning id
    `;
    return school.id;
  }

  async function insertUser(
    role: Profile['role'],
    schoolId: string | null,
  ): Promise<Profile> {
    const [user] = await sql<{ id: string }[]>`
      insert into users (name, email, password_hash, role, school_id)
      values (
        ${`RLS ${role}`}, ${`rls-${role}-${randomUUID()}@test.local`},
        'not-a-real-hash', ${role}, ${schoolId}
      ) returning id
    `;
    return { userId: user.id, role, schoolId };
  }

  async function insertClassroom(schoolId: string, name: string) {
    const [academicYear] = await sql<{ id: string }[]>`
      insert into academic_years (school_id, year, start_date, end_date, status)
      values (${schoolId}, 2099, '2099-02-01', '2099-12-15', 'inactive')
      returning id
    `;
    const [classroom] = await sql<{ id: string }[]>`
      insert into classrooms (name, academic_year_id, school_id)
      values (${name}, ${academicYear.id}, ${schoolId}) returning id
    `;
    return classroom.id;
  }

  async function insertEnrolledStudent(
    schoolId: string,
    classroomId: string,
    name: string,
  ): Promise<string> {
    const [student] = await sql<{ id: string }[]>`
      insert into students (name, date_of_birth, school_id, network_id)
      values (${name}, '2021-05-10', ${schoolId}, ${network.id}) returning id
    `;
    await sql`
      insert into enrollments (student_id, classroom_id, start_date, school_id)
      values (${student.id}, ${classroomId}, '2099-02-01', ${schoolId})
    `;
    return student.id;
  }

  async function insertRecord(
    studentId: string,
    teacherId: string,
    schoolId: string,
  ): Promise<string> {
    const [record] = await sql<{ id: string }[]>`
      insert into pedagogical_records
        (description, record_type, student_id, teacher_id, school_id)
      values ('Registro de teste RLS', 'informative', ${studentId},
              ${teacherId}, ${schoolId})
      returning id
    `;
    return record.id;
  }

  const schoolA = await insertSchool(
    `Escola RLS A ${suffix}`,
    '81.111.111/0001-11',
  );
  const schoolB = await insertSchool(
    `Escola RLS B ${suffix}`,
    '82.222.222/0001-22',
  );

  const coordinatorA = await insertUser('coordinator', schoolA);
  const coordinatorB = await insertUser('coordinator', schoolB);
  const teacherA1 = await insertUser('teacher', schoolA);
  const teacherA2 = await insertUser('teacher', schoolA);
  const teacherB = await insertUser('teacher', schoolB);
  const guardianA1 = await insertUser('guardian', null);
  const otherGuardian = await insertUser('guardian', null);
  const support = await insertUser('support', null);

  const classroomA1 = await insertClassroom(schoolA, 'Turma A1');
  const classroomA2 = await insertClassroom(schoolA, 'Turma A2');
  const classroomB1 = await insertClassroom(schoolB, 'Turma B1');

  await sql`
    insert into teacher_assignments (teacher_id, classroom_id, school_id) values
      (${teacherA1.userId}, ${classroomA1}, ${schoolA}),
      (${teacherA2.userId}, ${classroomA2}, ${schoolA}),
      (${teacherB.userId}, ${classroomB1}, ${schoolB})
  `;

  const studentA1 = await insertEnrolledStudent(
    schoolA,
    classroomA1,
    'Aluno A1',
  );
  const studentA2 = await insertEnrolledStudent(
    schoolA,
    classroomA2,
    'Aluno A2',
  );
  const studentB1 = await insertEnrolledStudent(
    schoolB,
    classroomB1,
    'Aluno B1',
  );

  await sql`
    insert into guardian_links (student_id, guardian_id, approved_by_id, school_id)
    values (${studentA1}, ${guardianA1.userId}, ${coordinatorA.userId}, ${schoolA})
  `;

  return {
    schoolA,
    schoolB,
    classroomA1,
    classroomA2,
    classroomB1,
    studentA1,
    studentA2,
    studentB1,
    recordA1: await insertRecord(studentA1, teacherA1.userId, schoolA),
    recordA2: await insertRecord(studentA2, teacherA2.userId, schoolA),
    recordB1: await insertRecord(studentB1, teacherB.userId, schoolB),
    coordinatorA,
    coordinatorB,
    teacherA1,
    teacherA2,
    guardianA1,
    otherGuardian,
    support,
  };
}
