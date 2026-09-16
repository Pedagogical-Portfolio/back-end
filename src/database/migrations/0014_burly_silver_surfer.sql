CREATE TABLE "education_networks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"header_line_1" text,
	"header_line_2" text,
	"header_line_3" text,
	"brand_line" text,
	"footer_line" text,
	"logo_path" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- `schools.network_id` é NOT NULL no estado final, mas a migration gerada
-- automaticamente fazia `ADD COLUMN ... NOT NULL` direto, o que falha numa
-- tabela que já tem escolas (o piloto tem). Sequência segura abaixo:
-- adiciona nula -> cria uma rede padrão SE houver escola para adotar ->
-- faz o backfill -> só então trava como NOT NULL.
ALTER TABLE "schools" ADD COLUMN "network_id" uuid;--> statement-breakpoint
DO $$
DECLARE
	default_network_id uuid;
BEGIN
	IF EXISTS (SELECT 1 FROM "schools") THEN
		-- Identidade institucional fica toda NULA de propósito: sem ela
		-- configurada, o relatório sai com cabeçalho genérico e neutro
		-- (Cenário 1 da seção 8), e a instituição personaliza pela interface.
		INSERT INTO "education_networks" ("name")
		VALUES ('Rede de ensino')
		RETURNING "id" INTO default_network_id;

		UPDATE "schools" SET "network_id" = default_network_id WHERE "network_id" IS NULL;
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "schools" ALTER COLUMN "network_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_network_id_education_networks_id_fk" FOREIGN KEY ("network_id") REFERENCES "public"."education_networks"("id") ON DELETE no action ON UPDATE no action;
