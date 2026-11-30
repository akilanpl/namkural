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
    activity TEXT NOT NULL CHECK (activity IN ('anc_visit','immunisation','follow_up','awareness','referral','counselling')),
    services_given TEXT NOT NULL DEFAULT '[]',
    danger_signs TEXT NOT NULL DEFAULT '[]',
    gestation_or_age_months INTEGER,
    next_visit_date TEXT,
    next_visit_place TEXT,
    transcript TEXT,
    language TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_id INTEGER UNIQUE REFERENCES visits(id),
    beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id),
    destination TEXT NOT NULL,
    referred_on TEXT NOT NULL,
    expected_on TEXT,
    clinician TEXT,
    source TEXT NOT NULL,
    attendance_source TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','attended','not_attended','cancelled','unknown')),
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS followups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_id INTEGER REFERENCES visits(id),
    beneficiary_id INTEGER NOT NULL REFERENCES beneficiaries(id),
    due_date TEXT NOT NULL,
    place TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
    reminder_times TEXT NOT NULL DEFAULT '[]',
    done_at TEXT,
    referral_id INTEGER UNIQUE REFERENCES referrals(id),
    programme TEXT
);

CREATE TABLE IF NOT EXISTS care_events (
    id INTEGER PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    fingerprint TEXT NOT NULL,
    kind TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    before_state TEXT,
    after_state TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kit_items (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE,
    unit TEXT NOT NULL COLLATE NOCASE,
    threshold INTEGER CHECK (threshold >= 0),
    batch TEXT NOT NULL DEFAULT '',
    expires_on TEXT,
    UNIQUE (name, unit, batch)
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES kit_items(id),
    event_id INTEGER NOT NULL UNIQUE REFERENCES care_events(id),
    kind TEXT NOT NULL CHECK (kind IN ('received','issued','adjusted','discarded')),
    quantity INTEGER NOT NULL CHECK (quantity != 0),
    moved_on TEXT NOT NULL,
    note TEXT
);
