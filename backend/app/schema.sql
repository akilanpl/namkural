PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS beneficiaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    aliases TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('pregnant','newborn','child','tb','other')),
    village TEXT,
    husband_name TEXT,
    husband_aliases TEXT NOT NULL DEFAULT '[]',
    gestation_or_age_months INTEGER
);

CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    idempotency_key TEXT NOT NULL UNIQUE,
    beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id),
    visit_date TEXT NOT NULL,
    category TEXT NOT NULL,
    activity TEXT NOT NULL CHECK (activity IN ('anc_visit','immunisation','follow_up','awareness','referral')),
    services_given TEXT NOT NULL DEFAULT '[]',
    danger_signs TEXT NOT NULL DEFAULT '[]',
    gestation_or_age_months INTEGER,
    next_visit_date TEXT,
    next_visit_place TEXT,
    transcript TEXT,
    language TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS followups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_id INTEGER NOT NULL REFERENCES visits(id),
    beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id),
    due_date TEXT NOT NULL,
    place TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
    reminder_times TEXT NOT NULL DEFAULT '[]',
    done_at TEXT
);
