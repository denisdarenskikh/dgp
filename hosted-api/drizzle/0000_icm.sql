CREATE TABLE IF NOT EXISTS dgp_checks (
    id TEXT PRIMARY KEY NOT NULL,
    edit_hash TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL,
    work_owner TEXT,
    work_version INTEGER NOT NULL DEFAULT 0,
    work_snapshot TEXT,
    work_writer TEXT,
    work_sequence INTEGER NOT NULL DEFAULT 0,
    work_open INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dgp_checks_created ON dgp_checks(created_at DESC, id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dgp_work_by_employee ON dgp_checks(work_owner, work_open, created_at DESC, id DESC) WHERE work_owner IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_creation_limits (
    hour BIGINT NOT NULL,
    network TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    PRIMARY KEY (hour, network)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_catalog_versions (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ksio','parcels')),
  base_id TEXT,
  created_at TEXT NOT NULL,
  published_at TEXT,
  parts INTEGER NOT NULL DEFAULT 0,
  features INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_catalog_parts (
  version_id TEXT NOT NULL REFERENCES dgp_catalog_versions(id),
  part INTEGER NOT NULL CHECK (part >= 0),
  hash TEXT NOT NULL,
  features INTEGER NOT NULL,
  named INTEGER NOT NULL,
  index_rows TEXT NOT NULL,
  PRIMARY KEY (version_id, part)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_catalog_heads (
  kind TEXT PRIMARY KEY NOT NULL,
  version_id TEXT NOT NULL REFERENCES dgp_catalog_versions(id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_staff_roles (
    name_key TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Администратор','Оператор','Наблюдатель')),
    email_hash TEXT UNIQUE,
    subject TEXT UNIQUE,
    owner INTEGER NOT NULL DEFAULT 0 CHECK (owner IN (0,1)),
    replacement TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    contact_email TEXT,
    role_login TEXT,
    manage_state INTEGER NOT NULL DEFAULT 0 CHECK (manage_state IN (0,1) AND (manage_state=0 OR role='Оператор')),
    password_hash TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS dgp_staff_role_accounts ON dgp_staff_roles(role_login) WHERE role_login IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS dgp_staff_role_accounts_lower ON dgp_staff_roles(lower(role_login)) WHERE role_login IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_staff_logins (
    digest TEXT PRIMARY KEY NOT NULL,
    subject TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('exchange','session')),
    expires BIGINT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dgp_staff_expirations ON dgp_staff_logins(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_staff_names (
  name_key TEXT NOT NULL PRIMARY KEY,
  employee_id TEXT NOT NULL,
  label TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dgp_staff_names_by_employee ON dgp_staff_names(employee_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_login_attempts (
  network_bucket TEXT NOT NULL PRIMARY KEY,
  expires BIGINT NOT NULL,
  attempts INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dgp_login_attempts_expiry ON dgp_login_attempts(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_staff_initializations (version INTEGER PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_ksio_materials (
    scheme TEXT PRIMARY KEY NOT NULL,
    revision INTEGER NOT NULL,
    files TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_material_drafts (
    id TEXT PRIMARY KEY NOT NULL,
    scheme TEXT NOT NULL,
    base_revision INTEGER NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    bytes INTEGER NOT NULL DEFAULT 0,
    sealed INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_material_draft_files (
    draft TEXT NOT NULL REFERENCES dgp_material_drafts(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    path_key TEXT NOT NULL,
    path TEXT NOT NULL,
    sha TEXT NOT NULL,
    size INTEGER NOT NULL,
    type TEXT NOT NULL,
    PRIMARY KEY (draft,ordinal),
    UNIQUE (draft,path_key)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_registry (
  registry_number INTEGER PRIMARY KEY,
  record_id TEXT NOT NULL UNIQUE REFERENCES dgp_checks(id),
  seed TEXT UNIQUE,
  case_number TEXT UNIQUE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_registry_initializations (
  version INTEGER PRIMARY KEY
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_registry_service_numbers (
  service_number TEXT NOT NULL PRIMARY KEY,
  record_id TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_registry_inactive (
  record_id TEXT PRIMARY KEY NOT NULL REFERENCES dgp_registry(record_id),
  base_version INTEGER NOT NULL,
  marked_at TEXT NOT NULL,
  marked_by TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_journal_runs (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  actor TEXT,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dgp_resource_codes (
  code TEXT PRIMARY KEY NOT NULL,
  resource TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dgp_resource_codes_by_resource ON dgp_resource_codes(resource);
