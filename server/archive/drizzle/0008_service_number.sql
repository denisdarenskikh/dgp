CREATE TABLE IF NOT EXISTS dgp_registry_service_numbers (
  service_number TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,
  record_id TEXT NOT NULL UNIQUE
);
