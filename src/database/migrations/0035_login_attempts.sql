CREATE TABLE "login_attempts" (
	"email" text PRIMARY KEY NOT NULL,
	"failed_count" integer NOT NULL,
	"locked_until" timestamp,
	"last_failed_at" timestamp NOT NULL,
	CONSTRAINT "login_attempts_email_normalized" CHECK ("login_attempts"."email" = lower(btrim("login_attempts"."email"))),
	CONSTRAINT "login_attempts_failed_count_positive" CHECK ("login_attempts"."failed_count" > 0)
);

--> statement-breakpoint
-- RLS na própria migration (CLAUDE.md). O login roda como dono da tabela (antes de haver usuário no
-- contexto), então não precisa de política. Nenhum perfil lê o contador; só o Suporte tem acesso direto.
ALTER TABLE "login_attempts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY support_all ON login_attempts FOR ALL TO app_rls
  USING (app_is_support())
  WITH CHECK (app_is_support());
--> statement-breakpoint
-- Desbloqueio ao redefinir a senha. Função (e não política de DELETE) porque o Postgres exige que a linha
-- também seja visível por uma política de leitura, e o Coordenador não deve ler o contador. O Suporte
-- desbloqueia qualquer conta; o Coordenador, só e-mail de usuário da própria escola. Mesmo padrão de
-- registration_numbers_in_use_in_network: lê como dono, com a checagem de perfil dentro da função.
CREATE OR REPLACE FUNCTION unlock_login_attempts(target_email text) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH removed AS (
      DELETE FROM login_attempts
      WHERE email = lower(btrim(target_email))
        AND (
          app_is_support()
          OR (
            app_role() = 'coordinator'
            AND email IN (SELECT lower(btrim(users.email)) FROM users WHERE users.school_id = app_school_id())
          )
        )
      RETURNING 1
    )
    SELECT count(*)::int FROM removed
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION unlock_login_attempts(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION unlock_login_attempts(text) TO app_rls;
