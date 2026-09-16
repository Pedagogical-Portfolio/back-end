CREATE TABLE "system_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"maintenance_mode_active" boolean DEFAULT false NOT NULL,
	"maintenance_message" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
