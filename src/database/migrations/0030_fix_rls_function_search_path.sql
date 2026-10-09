-- search_path fixo nas funções das políticas de RLS (alerta "Function Search Path Mutable" do Supabase); as SECURITY DEFINER já tinham desde a 0028.
ALTER FUNCTION app_user_id() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_role() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_school_id() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_is_support() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_is_school_staff() SET search_path = public, pg_temp;
--> statement-breakpoint
ALTER FUNCTION app_is_teacher() SET search_path = public, pg_temp;
