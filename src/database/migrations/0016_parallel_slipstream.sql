ALTER TABLE "students" ADD COLUMN "registration_number" text;--> statement-breakpoint
-- `network_id` é NOT NULL no estado final, mas a migration gerada fazia
-- `ADD COLUMN ... NOT NULL` direto, o que falha com alunos já cadastrados
-- (o piloto tem 20). Sequência segura: adiciona nula -> deriva a rede da
-- escola de cada aluno -> só então trava como NOT NULL.
ALTER TABLE "students" ADD COLUMN "network_id" uuid;--> statement-breakpoint
UPDATE "students" AS st
SET "network_id" = sc."network_id"
FROM "schools" AS sc
WHERE sc."id" = st."school_id" AND st."network_id" IS NULL;--> statement-breakpoint
ALTER TABLE "students" ALTER COLUMN "network_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_network_id_education_networks_id_fk" FOREIGN KEY ("network_id") REFERENCES "public"."education_networks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Matrícula única na rede. Postgres aceita múltiplos NULL num UNIQUE, então
-- os cadastros antigos (sem matrícula) não conflitam entre si.
ALTER TABLE "students" ADD CONSTRAINT "students_network_id_registration_number_unique" UNIQUE("network_id","registration_number");
