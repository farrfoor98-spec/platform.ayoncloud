CREATE TABLE IF NOT EXISTS "plan_os_templates" (
	"plan_id" uuid NOT NULL,
	"os_template_id" text NOT NULL,
	CONSTRAINT "plan_os_templates_plan_id_os_template_id_pk" PRIMARY KEY("plan_id","os_template_id")
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "renew_price" integer;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "renew_price" integer;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "plan_os_templates" ADD CONSTRAINT "plan_os_templates_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "plan_os_templates" ADD CONSTRAINT "plan_os_templates_os_template_id_os_templates_id_fk" FOREIGN KEY ("os_template_id") REFERENCES "public"."os_templates"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
