-- Recorte do Professor por turma (seção 2.1: "alunos das turmas vigentes
-- vinculadas a ele"). Na 0028 o Professor entrou como equipe da escola; aqui,
-- nas tabelas com dado de aluno, a política school_staff passa a exigir, para
-- o papel teacher, a turma/aluno de uma atribuição ativa. As demais tabelas
-- da escola (turmas, ciclos, calendário, comunicados...) seguem no nível da
-- escola. Uma política só por tabela (e não uma nova somada à antiga) porque
-- políticas permissivas se combinam com OR: a antiga continuaria liberando.

CREATE OR REPLACE FUNCTION app_is_teacher() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT coalesce(app_role() = 'teacher', false) $$;
--> statement-breakpoint
-- SECURITY DEFINER pelo mesmo motivo de app_guardian_student_ids(): lê como
-- dono, sem passar pelas políticas que dependem destas mesmas funções.
CREATE OR REPLACE FUNCTION app_teacher_classroom_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT classroom_id FROM teacher_assignments
    WHERE app_role() = 'teacher'
      AND teacher_id = app_user_id()
      AND school_id = app_school_id()
      AND status = 'active'
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_teacher_student_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT enrollments.student_id FROM enrollments
    WHERE enrollments.status = 'active'
      AND enrollments.classroom_id IN (SELECT app_teacher_classroom_ids())
  $$;
--> statement-breakpoint
DO $$
DECLARE
  function_signature text;
BEGIN
  FOREACH function_signature IN ARRAY ARRAY[
    'app_is_teacher()', 'app_teacher_classroom_ids()', 'app_teacher_student_ids()'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', function_signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_rls', function_signature);
  END LOOP;
END $$;
--> statement-breakpoint

-- Tabela -> condição extra do Professor. Convites (hash de token, convite de
-- responsável) não têm uso para o Professor.
DO $$
DECLARE
  scope record;
BEGIN
  FOR scope IN
    SELECT * FROM (VALUES
      ('students', 'id IN (SELECT app_teacher_student_ids())'),
      ('enrollments', 'classroom_id IN (SELECT app_teacher_classroom_ids())'),
      ('guardian_links', 'student_id IN (SELECT app_teacher_student_ids())'),
      ('pedagogical_records', 'student_id IN (SELECT app_teacher_student_ids())'),
      ('daily_logs', 'student_id IN (SELECT app_teacher_student_ids())'),
      ('attendance_records', 'classroom_id IN (SELECT app_teacher_classroom_ids())'),
      ('class_contents', 'classroom_id IN (SELECT app_teacher_classroom_ids())'),
      ('assessment_entries', 'student_id IN (SELECT app_teacher_student_ids())'),
      ('report_submissions', 'classroom_id IN (SELECT app_teacher_classroom_ids())'),
      ('invites', 'false')
    ) AS teacher_scope(table_name, teacher_condition)
  LOOP
    EXECUTE format('DROP POLICY school_staff ON public.%I', scope.table_name);
    EXECUTE format(
      'CREATE POLICY school_staff ON public.%I FOR ALL TO app_rls '
      'USING (app_is_school_staff() AND school_id = app_school_id() AND (NOT app_is_teacher() OR (%s))) '
      'WITH CHECK (app_is_school_staff() AND school_id = app_school_id() AND (NOT app_is_teacher() OR (%s)))',
      scope.table_name, scope.teacher_condition, scope.teacher_condition
    );
  END LOOP;
END $$;
--> statement-breakpoint

-- O que o Professor escreveu continua dele mesmo depois que o aluno muda de
-- turma (o service deixa ver/editar os próprios registros, diários e entregas
-- de relatório). Só leitura e edição: criar algo novo exige aluno/turma
-- vinculados (política acima) — numa política FOR ALL, "autor = eu" deixaria
-- o professor inserir registro para qualquer aluno da escola.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['pedagogical_records', 'daily_logs', 'report_submissions']
  LOOP
    EXECUTE format(
      'CREATE POLICY teacher_own_read ON public.%I FOR SELECT TO app_rls '
      'USING (app_is_teacher() AND school_id = app_school_id() AND teacher_id = app_user_id())',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY teacher_own_update ON public.%I FOR UPDATE TO app_rls '
      'USING (app_is_teacher() AND school_id = app_school_id() AND teacher_id = app_user_id()) '
      'WITH CHECK (app_is_teacher() AND school_id = app_school_id() AND teacher_id = app_user_id())',
      table_name
    );
  END LOOP;
END $$;
