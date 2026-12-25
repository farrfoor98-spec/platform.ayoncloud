CREATE TABLE IF NOT EXISTS "account_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid,
	"slot" text NOT NULL,
	"uploaded_by" uuid,
	"uploaded_phone_hash" text,
	"storage_key" text NOT NULL,
	"file_name_encrypted" text NOT NULL,
	"kind" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_documents_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "account_documents_account_slot_uq" ON "account_documents" USING btree ("account_id","slot") WHERE account_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_documents_phone_idx" ON "account_documents" USING btree ("uploaded_phone_hash","created_at");