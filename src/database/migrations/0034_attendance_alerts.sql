CREATE TABLE "attendance_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"classroom_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_term_id" uuid NOT NULL,
	"type" text NOT NULL,
	"absence_count" integer NOT NULL,
	"anchor_date" date NOT NULL,
	"last_absence_date" date NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_alerts_situation_unique" UNIQUE("student_id","classroom_id","academic_term_id","type","anchor_date"),
	CONSTRAINT "attendance_alerts_type_valid" CHECK ("attendance_alerts"."type" in ('consecutive_absences', 'term_absences')),
	CONSTRAINT "attendance_alerts_status_valid" CHECK ("attendance_alerts"."status" in ('active', 'resolved'))
);
--> statement-breakpoint
ALTER TABLE "attendance_alerts" ADD CONSTRAINT "attendance_alerts_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_alerts" ADD CONSTRAINT "attendance_alerts_classroom_id_classrooms_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "public"."classrooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_alerts" ADD CONSTRAINT "attendance_alerts_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_alerts" ADD CONSTRAINT "attendance_alerts_academic_term_id_academic_terms_id_fk" FOREIGN KEY ("academic_term_id") REFERENCES "public"."academic_terms"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- RLS na própria migration (CLAUDE.md): sem política, a API pública do Supabase leria a tabela inteira.
ALTER TABLE "attendance_alerts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY support_all ON attendance_alerts FOR ALL TO app_rls
  USING (app_is_support())
  WITH CHECK (app_is_support());
--> statement-breakpoint
-- Equipe da escola (Coordenador, Diretor, Pedagogo) vê a escola inteira; o Professor, só as turmas com
-- atribuição ativa (mesmo recorte de attendance_records, 0029). Responsável não tem política: não vê.
CREATE POLICY school_staff ON attendance_alerts FOR ALL TO app_rls
  USING (app_is_school_staff() AND school_id = app_school_id() AND (NOT app_is_teacher() OR (classroom_id IN (SELECT app_teacher_classroom_ids()))))
  WITH CHECK (app_is_school_staff() AND school_id = app_school_id() AND (NOT app_is_teacher() OR (classroom_id IN (SELECT app_teacher_classroom_ids()))));
