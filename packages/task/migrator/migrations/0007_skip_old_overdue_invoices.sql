-- change add-notifications, Migration Plan п.3: счета, просроченные до выкладки, не получают напоминаний задним числом.
UPDATE "invoices" SET "overdue_notified_at" = now() WHERE "status" = 'open' AND "due_at" < now() AND "overdue_notified_at" IS NULL;
