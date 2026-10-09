ALTER TABLE "report_submissions" DROP CONSTRAINT "report_submissions_report_cycle_id_teacher_id_classroom_id_unique";--> statement-breakpoint
-- Entregas existentes não têm como ser classificadas num dos 3 blocos
-- novos (Frequência/Avaliação/Conteúdo) — decisão confirmada com o
-- usuário: descartar em vez de migrar como um 4º bloco "Geral". Os ciclos
-- ainda abertos são cancelados junto, para não sobrarem sem nenhuma
-- entrega visível; a Direção reabre do zero já no formato novo.
DELETE FROM "report_submissions";--> statement-breakpoint
UPDATE "report_cycles" SET "status" = 'canceled' WHERE "status" = 'open';--> statement-breakpoint
ALTER TABLE "report_submissions" ADD COLUMN "type" text NOT NULL;--> statement-breakpoint
ALTER TABLE "report_submissions" ADD CONSTRAINT "report_submissions_report_cycle_id_teacher_id_classroom_id_type_unique" UNIQUE("report_cycle_id","teacher_id","classroom_id","type");
