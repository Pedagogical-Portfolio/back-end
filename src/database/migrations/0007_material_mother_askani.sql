CREATE TABLE "bncc_competencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"description" text NOT NULL,
	"experience_field" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bncc_competencies_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "pedagogical_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"description" text NOT NULL,
	"record_type" text NOT NULL,
	"media_url" text,
	"offline_id" text,
	"synced" boolean DEFAULT true NOT NULL,
	"is_development_milestone" boolean DEFAULT false NOT NULL,
	"student_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"school_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"recorded_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pedagogical_records_offline_id_unique" UNIQUE("offline_id")
);
--> statement-breakpoint
CREATE TABLE "pedagogical_record_competencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pedagogical_record_id" uuid NOT NULL,
	"bncc_competency_id" uuid NOT NULL,
	CONSTRAINT "pedagogical_record_competencies_pedagogical_record_id_bncc_competency_id_unique" UNIQUE("pedagogical_record_id","bncc_competency_id")
);
--> statement-breakpoint
ALTER TABLE "pedagogical_records" ADD CONSTRAINT "pedagogical_records_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedagogical_records" ADD CONSTRAINT "pedagogical_records_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedagogical_records" ADD CONSTRAINT "pedagogical_records_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedagogical_record_competencies" ADD CONSTRAINT "pedagogical_record_competencies_pedagogical_record_id_pedagogical_records_id_fk" FOREIGN KEY ("pedagogical_record_id") REFERENCES "public"."pedagogical_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedagogical_record_competencies" ADD CONSTRAINT "pedagogical_record_competencies_bncc_competency_id_bncc_competencies_id_fk" FOREIGN KEY ("bncc_competency_id") REFERENCES "public"."bncc_competencies"("id") ON DELETE no action ON UPDATE no action;