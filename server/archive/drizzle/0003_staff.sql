CREATE TABLE dgp_staff_roles (
    name_key TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('Администратор','Оператор','Наблюдатель')),
    email_hash TEXT UNIQUE,
    subject TEXT UNIQUE,
    owner INTEGER NOT NULL DEFAULT 0 CHECK (owner IN (0,1)),
    replacement TEXT,
    version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE dgp_staff_logins (
    digest TEXT PRIMARY KEY NOT NULL,
    subject TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('exchange','session')),
    expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX dgp_staff_expirations ON dgp_staff_logins(expires);
