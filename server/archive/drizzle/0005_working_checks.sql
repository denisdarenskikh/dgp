ALTER TABLE dgp_checks ADD COLUMN work_owner TEXT;
--> statement-breakpoint
ALTER TABLE dgp_checks ADD COLUMN work_version INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE dgp_checks ADD COLUMN work_snapshot TEXT;
--> statement-breakpoint
ALTER TABLE dgp_checks ADD COLUMN work_writer TEXT;
--> statement-breakpoint
ALTER TABLE dgp_checks ADD COLUMN work_sequence INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE dgp_checks ADD COLUMN work_open INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX dgp_work_by_employee ON dgp_checks(work_owner, work_open, created_at DESC, id DESC) WHERE work_owner IS NOT NULL;
