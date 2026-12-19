ALTER TABLE dgp_staff_roles ADD COLUMN contact_email TEXT;
--> statement-breakpoint
ALTER TABLE dgp_staff_roles ADD COLUMN role_login TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX dgp_staff_role_accounts ON dgp_staff_roles(role_login) WHERE role_login IS NOT NULL;
--> statement-breakpoint
CREATE TABLE dgp_staff_names (
  name_key TEXT NOT NULL PRIMARY KEY,
  employee_id TEXT NOT NULL,
  label TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX dgp_staff_names_by_employee ON dgp_staff_names(employee_id);
--> statement-breakpoint
CREATE TABLE dgp_login_attempts (
  network_bucket TEXT NOT NULL PRIMARY KEY,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX dgp_login_attempts_expiry ON dgp_login_attempts(expires);
--> statement-breakpoint
CREATE TABLE dgp_staff_initializations (version INTEGER PRIMARY KEY NOT NULL);
