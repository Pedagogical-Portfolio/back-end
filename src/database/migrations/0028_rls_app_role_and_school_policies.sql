-- Políticas do RLS. O backend roda cada requisição autenticada como o papel
-- restrito app_rls (sem BYPASSRLS), com o contexto do usuário em
-- app.user_id / app.role / app.school_id (RlsContextInterceptor). Estas
-- políticas leem esse contexto. Login, aceite de convite, seed e scripts
-- continuam como dono das tabelas (fora do RLS), sob controle da aplicação.
-- Refinamento do Professor por turma vem na próxima migration.

-- 1. Papel restrito -----------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rls') THEN
    CREATE ROLE app_rls NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
--> statement-breakpoint
-- Quem roda as migrations (e a aplicação) precisa poder fazer SET ROLE app_rls.
GRANT app_rls TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_rls;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rls;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_rls;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rls;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_rls;
--> statement-breakpoint

-- 2. Contexto da requisição ---------------------------------------------------
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_role() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.role', true), '') $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_school_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.school_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_is_support() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT coalesce(app_role() = 'support', false) $$;
--> statement-breakpoint
-- Equipe com escola fixa no token (Professor incluído no nível da escola; o
-- recorte por turma do Professor é a próxima migration).
CREATE OR REPLACE FUNCTION app_is_school_staff() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$
    SELECT coalesce(
      app_role() IN ('coordinator', 'principal', 'pedagogue', 'teacher')
        AND app_school_id() IS NOT NULL,
      false
    )
  $$;
--> statement-breakpoint
-- SECURITY DEFINER: lê guardian_links como dono (sem RLS) pra evitar
-- recursão de política; o filtro pelo próprio usuário está na função.
CREATE OR REPLACE FUNCTION app_guardian_student_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT student_id FROM guardian_links
    WHERE app_role() = 'guardian'
      AND guardian_id = app_user_id()
      AND status = 'active'
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_guardian_school_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT school_id FROM guardian_links
    WHERE app_role() = 'guardian'
      AND guardian_id = app_user_id()
      AND status = 'active'
  $$;
--> statement-breakpoint
-- Checagem de duplicidade da importação de alunos: a matrícula é única por
-- REDE, mas com RLS a escola não enxerga alunos das outras escolas da rede.
-- Devolve só os números já usados (nenhum dado de aluno), e só da rede da
-- própria escola do usuário (ou qualquer rede, para o Suporte).
CREATE OR REPLACE FUNCTION registration_numbers_in_use_in_network(
  target_network_id uuid,
  candidate_numbers text[]
) RETURNS SETOF text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT students.registration_number
    FROM students
    WHERE students.network_id = target_network_id
      AND students.registration_number = ANY (candidate_numbers)
      AND (
        app_is_support()
        OR target_network_id = (SELECT network_id FROM schools WHERE id = app_school_id())
      )
  $$;
--> statement-breakpoint
-- Fora do backend ninguém executa estas funções (inclusive a API pública
-- do Supabase).
DO $$
DECLARE
  function_signature text;
BEGIN
  FOREACH function_signature IN ARRAY ARRAY[
    'app_user_id()', 'app_role()', 'app_school_id()', 'app_is_support()',
    'app_is_school_staff()', 'app_guardian_student_ids()',
    'app_guardian_school_ids()',
    'registration_numbers_in_use_in_network(uuid, text[])'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', function_signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_rls', function_signature);
  END LOOP;
END $$;
--> statement-breakpoint

-- 3. Suporte: acesso total, em toda tabela (decisão do usuário) ---------------
DO $$
DECLARE
  table_record record;
BEGIN
  FOR table_record IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'CREATE POLICY support_all ON public.%I FOR ALL TO app_rls USING (app_is_support()) WITH CHECK (app_is_support())',
      table_record.tablename
    );
  END LOOP;
END $$;
--> statement-breakpoint

-- 4. Equipe da escola: só a própria escola, em toda tabela com school_id ------
DO $$
DECLARE
  table_record record;
BEGIN
  FOR table_record IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'school_id'
  LOOP
    EXECUTE format(
      'CREATE POLICY school_staff ON public.%I FOR ALL TO app_rls USING (app_is_school_staff() AND school_id = app_school_id()) WITH CHECK (app_is_school_staff() AND school_id = app_school_id())',
      table_record.table_name
    );
  END LOOP;
END $$;
--> statement-breakpoint

-- 5. Tabelas de ligação (sem school_id): herdam a visibilidade do registro
-- pai — o subselect já passa pelas políticas do pai para o usuário atual.
CREATE POLICY via_parent ON calendar_event_classrooms FOR ALL TO app_rls
  USING (event_id IN (SELECT id FROM calendar_events))
  WITH CHECK (event_id IN (SELECT id FROM calendar_events));
--> statement-breakpoint
CREATE POLICY via_parent ON class_content_highlights FOR ALL TO app_rls
  USING (class_content_id IN (SELECT id FROM class_contents))
  WITH CHECK (class_content_id IN (SELECT id FROM class_contents));
--> statement-breakpoint
CREATE POLICY via_parent ON pedagogical_record_competencies FOR ALL TO app_rls
  USING (pedagogical_record_id IN (SELECT id FROM pedagogical_records))
  WITH CHECK (pedagogical_record_id IN (SELECT id FROM pedagogical_records));
--> statement-breakpoint
-- Confirmações de leitura: a equipe vê as dos comunicados da própria escola;
-- o Responsável, só as próprias (próximo bloco).
CREATE POLICY school_staff ON read_receipts FOR ALL TO app_rls
  USING (app_is_school_staff() AND announcement_id IN (SELECT id FROM announcements))
  WITH CHECK (app_is_school_staff() AND announcement_id IN (SELECT id FROM announcements));
--> statement-breakpoint

-- 6. Escola, rede e catálogos -----------------------------------------------
CREATE POLICY own_school ON schools FOR SELECT TO app_rls
  USING (id = app_school_id() OR id IN (SELECT app_guardian_school_ids()));
--> statement-breakpoint
-- O subselect em schools já vem filtrado pela política acima.
CREATE POLICY own_network ON education_networks FOR SELECT TO app_rls
  USING (id IN (SELECT network_id FROM schools));
--> statement-breakpoint
-- Identidade da rede (nome, cabeçalhos, brasão) — editada por Coordenador e
-- Diretor (EducationNetworksService).
CREATE POLICY own_network_identity ON education_networks FOR UPDATE TO app_rls
  USING (app_role() IN ('coordinator', 'principal') AND id IN (SELECT network_id FROM schools))
  WITH CHECK (app_role() IN ('coordinator', 'principal') AND id IN (SELECT network_id FROM schools));
--> statement-breakpoint
CREATE POLICY own_network ON assessment_actions FOR SELECT TO app_rls
  USING (network_id IN (SELECT network_id FROM schools));
--> statement-breakpoint
CREATE POLICY catalog_read ON bncc_competencies FOR SELECT TO app_rls
  USING (true);
--> statement-breakpoint
CREATE POLICY settings_read ON system_settings FOR SELECT TO app_rls
  USING (true);
--> statement-breakpoint

-- 7. Usuários ------------------------------------------------------------------
-- A própria conta (perfil, troca de senha) — vale para todo perfil.
CREATE POLICY self ON users FOR ALL TO app_rls
  USING (id = app_user_id())
  WITH CHECK (id = app_user_id());
--> statement-breakpoint
-- Responsáveis não têm school_id: a equipe enxerga os vinculados a alunos
-- da própria escola (o subselect em guardian_links já vem filtrado).
CREATE POLICY school_staff_guardians ON users FOR ALL TO app_rls
  USING (app_is_school_staff() AND id IN (SELECT guardian_id FROM guardian_links))
  WITH CHECK (app_is_school_staff() AND id IN (SELECT guardian_id FROM guardian_links));
--> statement-breakpoint
-- Responsável vê a equipe das escolas dos filhos (ex.: nome do professor na
-- timeline) — nunca outros responsáveis.
CREATE POLICY guardian_school_staff ON users FOR SELECT TO app_rls
  USING (role <> 'guardian' AND school_id IN (SELECT app_guardian_school_ids()));
--> statement-breakpoint

-- 8. Responsável: só os próprios filhos e o que pertence a eles --------------
CREATE POLICY guardian_children ON students FOR SELECT TO app_rls
  USING (id IN (SELECT app_guardian_student_ids()));
--> statement-breakpoint
CREATE POLICY guardian_own ON guardian_links FOR SELECT TO app_rls
  USING (app_role() = 'guardian' AND guardian_id = app_user_id());
--> statement-breakpoint
CREATE POLICY guardian_children ON enrollments FOR SELECT TO app_rls
  USING (student_id IN (SELECT app_guardian_student_ids()));
--> statement-breakpoint
CREATE POLICY guardian_children ON pedagogical_records FOR SELECT TO app_rls
  USING (student_id IN (SELECT app_guardian_student_ids()));
--> statement-breakpoint
CREATE POLICY guardian_children ON daily_logs FOR SELECT TO app_rls
  USING (student_id IN (SELECT app_guardian_student_ids()));
--> statement-breakpoint
CREATE POLICY guardian_schools ON classrooms FOR SELECT TO app_rls
  USING (school_id IN (SELECT app_guardian_school_ids()));
--> statement-breakpoint
CREATE POLICY guardian_schools ON calendar_events FOR SELECT TO app_rls
  USING (visible_to_guardians AND school_id IN (SELECT app_guardian_school_ids()));
--> statement-breakpoint
CREATE POLICY guardian_schools ON announcements FOR SELECT TO app_rls
  USING (school_id IN (SELECT app_guardian_school_ids()));
--> statement-breakpoint
CREATE POLICY guardian_own ON read_receipts FOR ALL TO app_rls
  USING (app_role() = 'guardian' AND guardian_id = app_user_id())
  WITH CHECK (app_role() = 'guardian' AND guardian_id = app_user_id());
--> statement-breakpoint

-- 9. Notificações: cada um as próprias (a equipe já vê as da escola pelo
-- bloco 4).
CREATE POLICY own_notifications ON notifications FOR ALL TO app_rls
  USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id());
