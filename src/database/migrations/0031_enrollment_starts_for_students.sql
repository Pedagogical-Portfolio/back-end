-- Frequência retroativa: detectar se o aluno veio de outra turma exige ler a matrícula anterior, que o RLS esconde do Professor.
-- Devolve só aluno, turma e data de início; restrito à escola do usuário e, para o Professor, aos alunos das turmas dele.
CREATE OR REPLACE FUNCTION enrollment_starts_for_students(
  target_school_id uuid,
  target_student_ids uuid[]
) RETURNS TABLE (student_id uuid, classroom_id uuid, start_date timestamp)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT enrollments.student_id, enrollments.classroom_id, enrollments.start_date
    FROM enrollments
    WHERE enrollments.school_id = target_school_id
      AND enrollments.student_id = ANY (target_student_ids)
      AND (app_is_support() OR target_school_id = app_school_id())
      AND (NOT app_is_teacher() OR enrollments.student_id IN (SELECT app_teacher_student_ids()))
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION enrollment_starts_for_students(uuid, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION enrollment_starts_for_students(uuid, uuid[]) TO app_rls;
