-- Fatia 1 do RLS: fechar a API REST pública do Supabase (PostgREST/chave
-- anon). O frontend nunca usa essa API — só o backend acessa o banco, como
-- dono das tabelas, e dono não é afetado por RLS sem FORCE. Ligar RLS sem
-- nenhuma política para anon/authenticated = a API pública não enxerga nem
-- grava nada. As políticas por escola/perfil vêm na Fatia 2.

-- Todas as tabelas de public, inclusive as que existirem quando esta
-- migration rodar. Tabela criada depois precisa ligar RLS na própria
-- migration (regra do CLAUDE.md; o teste rls-enabled.spec.ts pega o esquecimento).
DO $$
DECLARE
  table_record record;
BEGIN
  FOR table_record IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_record.tablename);
  END LOOP;
END $$;
--> statement-breakpoint

-- Segunda trava: tira qualquer permissão dos papéis da API pública do
-- Supabase, inclusive para tabelas criadas no futuro pelo mesmo usuário das
-- migrations. Esses papéis só existem no Supabase — no Postgres local do
-- docker o bloco não faz nada.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
