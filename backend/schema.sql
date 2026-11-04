-- KilimoSmart database schema (SQLite, Third Normal Form, 24 tables)
-- Telemetry in this project is SIMULATED. See docs/limitations.
PRAGMA foreign_keys = ON;

-- 1. Lookup: where the pilot runs ------------------------------------------
CREATE TABLE IF NOT EXISTS geographic_regions (
    region_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    state_name  TEXT NOT NULL,
    county_name TEXT NOT NULL,
    UNIQUE (state_name, county_name)
);

-- 2. Cooperatives belong to one region ------------------------------------
CREATE TABLE IF NOT EXISTS cooperatives (
    cooperative_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,
    region_id      INTEGER NOT NULL,
    UNIQUE (name, region_id),
    FOREIGN KEY (region_id) REFERENCES geographic_regions(region_id)
);

-- 3. Staff and buyer accounts (farmers never log in) ----------------------
CREATE TABLE IF NOT EXISTS users (
    user_id        INTEGER PRIMARY KEY AUTOINCREMENT,
    email          TEXT NOT NULL UNIQUE,
    password_hash  TEXT NOT NULL,
    full_name      TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 100),
    role           TEXT NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'BUYER')),
    cooperative_id INTEGER,
    is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    -- an operator must belong to a cooperative (simple tenancy)
    CHECK (role <> 'OPERATOR' OR cooperative_id IS NOT NULL),
    FOREIGN KEY (cooperative_id) REFERENCES cooperatives(cooperative_id)
);

-- 4. Farmers receive SMS only. County is reached via the cooperative. ------
CREATE TABLE IF NOT EXISTS farmers (
    farmer_id          INTEGER PRIMARY KEY AUTOINCREMENT,
    cooperative_id     INTEGER NOT NULL,
    full_name          TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 100),
    -- South Sudan numbers: +211 followed by 9 digits
    phone_number       TEXT NOT NULL UNIQUE
        CHECK (phone_number GLOB '+211[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
    preferred_language TEXT NOT NULL DEFAULT 'en',
    created_by_user_id INTEGER NOT NULL,
    FOREIGN KEY (cooperative_id)     REFERENCES cooperatives(cooperative_id),
    FOREIGN KEY (created_by_user_id) REFERENCES users(user_id)
);

-- 5. Lookup: crops ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS crops (
    crop_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    crop_code TEXT NOT NULL UNIQUE,   -- SORGHUM, GROUNDNUT
    crop_name TEXT NOT NULL
);

-- 6. Field nodes (simulated now, hardware later). The key is stored HASHED.
CREATE TABLE IF NOT EXISTS sensor_nodes (
    node_id       INTEGER PRIMARY KEY AUTOINCREMENT,
    device_uid    TEXT NOT NULL UNIQUE,
    node_key_hash TEXT NOT NULL,      -- SHA-256 of a high-entropy node key
    farmer_id     INTEGER NOT NULL,
    crop_id       INTEGER NOT NULL,
    status        TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    FOREIGN KEY (farmer_id) REFERENCES farmers(farmer_id),
    FOREIGN KEY (crop_id)   REFERENCES crops(crop_id)
);

-- 7. Readings (fact table). Ranges mirror the Pydantic ingest schema. ------
CREATE TABLE IF NOT EXISTS telemetry_readings (
    reading_id               INTEGER PRIMARY KEY AUTOINCREMENT,
    node_id                  INTEGER NOT NULL,
    soil_moisture_percentage REAL NOT NULL
        CHECK (soil_moisture_percentage >= 0 AND soil_moisture_percentage <= 100),
    ambient_temperature_c    REAL NOT NULL
        CHECK (ambient_temperature_c >= -10 AND ambient_temperature_c <= 60),
    agronomic_index          REAL NOT NULL    -- SIMULATED 0-100 score, not a lab measurement
        CHECK (agronomic_index >= 0 AND agronomic_index <= 100),
    recorded_at              TEXT NOT NULL,   -- ISO-8601 from the node
    ingested_at              TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (node_id) REFERENCES sensor_nodes(node_id)
);
CREATE INDEX IF NOT EXISTS idx_readings_node_time ON telemetry_readings (node_id, recorded_at);

-- 8. SMS wording, one row per template and language ------------------------
CREATE TABLE IF NOT EXISTS alert_templates (
    template_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    template_key TEXT NOT NULL UNIQUE,        -- e.g. moisture_low_en
    locale       TEXT NOT NULL,
    body         TEXT NOT NULL CHECK (length(body) > 0)
);

-- 9. Rules: crop + metric + threshold -> template ---------------------------
CREATE TABLE IF NOT EXISTS alert_rules (
    rule_id     INTEGER PRIMARY KEY AUTOINCREMENT,
    crop_id     INTEGER NOT NULL,
    metric      TEXT NOT NULL CHECK (metric IN ('SOIL_MOISTURE', 'TEMPERATURE', 'AGRONOMIC_INDEX')),
    operator    TEXT NOT NULL CHECK (operator IN ('LT', 'LTE', 'GT', 'GTE')),
    threshold   REAL NOT NULL,
    severity    TEXT NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
    template_id INTEGER NOT NULL,
    is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    UNIQUE (crop_id, metric, severity),
    FOREIGN KEY (crop_id)     REFERENCES crops(crop_id),
    FOREIGN KEY (template_id) REFERENCES alert_templates(template_id)
);

-- 10. A rule that fired on a reading (immutable log) -----------------------
CREATE TABLE IF NOT EXISTS alert_events (
    event_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    reading_id INTEGER NOT NULL,
    rule_id    INTEGER NOT NULL,
    farmer_id  INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reading_id) REFERENCES telemetry_readings(reading_id),
    FOREIGN KEY (rule_id)    REFERENCES alert_rules(rule_id),
    FOREIGN KEY (farmer_id)  REFERENCES farmers(farmer_id)
);

-- 11. Every SMS attempted (immutable log) ----------------------------------
CREATE TABLE IF NOT EXISTS sms_messages (
    sms_id       INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id     INTEGER NOT NULL,
    phone_number TEXT NOT NULL,
    body         TEXT NOT NULL,
    provider     TEXT NOT NULL,            -- AFRICAS_TALKING | LOG
    provider_ref TEXT,
    status       TEXT NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'FAILED')),
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (event_id) REFERENCES alert_events(event_id)
);

-- 12. Pooled listings posted by operators. County via the cooperative. -----
CREATE TABLE IF NOT EXISTS market_listings (
    listing_id              INTEGER PRIMARY KEY AUTOINCREMENT,
    cooperative_id          INTEGER NOT NULL,
    farmer_id               INTEGER,       -- optional attribution
    crop_id                 INTEGER NOT NULL,
    volume_kg               REAL NOT NULL CHECK (volume_kg > 0),
    asking_price_ssp_per_kg REAL NOT NULL CHECK (asking_price_ssp_per_kg >= 0),
    status                  TEXT NOT NULL DEFAULT 'AVAILABLE'
        CHECK (status IN ('AVAILABLE', 'RESERVED', 'SOLD', 'WITHDRAWN')),
    created_by_user_id      INTEGER NOT NULL,
    created_at              TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (cooperative_id)     REFERENCES cooperatives(cooperative_id),
    FOREIGN KEY (farmer_id)          REFERENCES farmers(farmer_id),
    FOREIGN KEY (crop_id)            REFERENCES crops(crop_id),
    FOREIGN KEY (created_by_user_id) REFERENCES users(user_id)
);

-- 13. Payloads the ingest API refused --------------------------------------
CREATE TABLE IF NOT EXISTS ingest_rejections (
    rejection_id INTEGER PRIMARY KEY AUTOINCREMENT,
    raw_body     TEXT NOT NULL,
    reason       TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 14. A buyer asking a cooperative about one listing --------------------------
-- The cooperative sees the buyer's name and email (to reply). Buyers never see farmers.
CREATE TABLE IF NOT EXISTS buyer_inquiries (
    inquiry_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id    INTEGER NOT NULL,
    buyer_user_id INTEGER NOT NULL,
    volume_kg     REAL CHECK (volume_kg IS NULL OR volume_kg > 0),
    message       TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
    status        TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'HANDLED')),
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (listing_id)    REFERENCES market_listings(listing_id),
    FOREIGN KEY (buyer_user_id) REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_inquiries_listing ON buyer_inquiries (listing_id);
CREATE INDEX IF NOT EXISTS idx_inquiries_buyer ON buyer_inquiries (buyer_user_id);

-- 15. Security and operations events an administrator can review ---------------
-- Written from the "kilimosmart.security" logger. Never holds passwords, tokens or node keys.
CREATE TABLE IF NOT EXISTS audit_log (
    audit_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    level      TEXT NOT NULL CHECK (level IN ('INFO', 'WARNING')),
    action     TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_log (audit_id DESC);

-- 16. Season calendar: a planned advisory text for one crop in one cooperative --
-- The operator writes the wording. Nothing is sent until the operator chooses "Send now".
CREATE TABLE IF NOT EXISTS season_tasks (
    task_id        INTEGER PRIMARY KEY AUTOINCREMENT,
    cooperative_id INTEGER NOT NULL,
    crop_id        INTEGER NOT NULL,
    title          TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
    message        TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 320),
    due_date       TEXT NOT NULL,                       -- YYYY-MM-DD
    status         TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'SENT', 'SKIPPED')),
    sent_at        TEXT,
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (cooperative_id) REFERENCES cooperatives(cooperative_id),
    FOREIGN KEY (crop_id)        REFERENCES crops(crop_id)
);
CREATE INDEX IF NOT EXISTS idx_season_coop_due ON season_tasks (cooperative_id, due_date);

-- 17. Questions farmers ask (by text or call), logged by staff and answered by SMS ----
CREATE TABLE IF NOT EXISTS farmer_questions (
    question_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    cooperative_id INTEGER NOT NULL,
    farmer_id      INTEGER NOT NULL,
    question       TEXT NOT NULL CHECK (length(question) BETWEEN 1 AND 500),
    answer         TEXT CHECK (answer IS NULL OR length(answer) BETWEEN 1 AND 320),
    status         TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ANSWERED')),
    reply_status   TEXT CHECK (reply_status IS NULL OR reply_status IN ('SENT', 'FAILED')),
    created_at     TEXT NOT NULL DEFAULT (datetime('now')),
    answered_at    TEXT,
    FOREIGN KEY (cooperative_id) REFERENCES cooperatives(cooperative_id),
    FOREIGN KEY (farmer_id)      REFERENCES farmers(farmer_id)
);
CREATE INDEX IF NOT EXISTS idx_questions_coop_status ON farmer_questions (cooperative_id, status);

-- 18. Every advisory SMS (season reminders and answers). Alert texts stay in sms_messages. ----
CREATE TABLE IF NOT EXISTS advisory_messages (
    message_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    kind         TEXT NOT NULL CHECK (kind IN ('SEASON', 'ANSWER')),
    task_id      INTEGER,
    question_id  INTEGER,
    farmer_id    INTEGER NOT NULL,
    phone_number TEXT NOT NULL,
    body         TEXT NOT NULL,
    provider     TEXT NOT NULL,
    provider_ref TEXT,
    status       TEXT NOT NULL CHECK (status IN ('SENT', 'FAILED')),
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (task_id)     REFERENCES season_tasks(task_id),
    FOREIGN KEY (question_id) REFERENCES farmer_questions(question_id),
    FOREIGN KEY (farmer_id)   REFERENCES farmers(farmer_id)
);
CREATE INDEX IF NOT EXISTS idx_advisory_task ON advisory_messages (task_id);

-- 19. Email verification for buyer access requests -------------------------------
-- Only a SHA-256 hash of the emailed token is stored. An administrator can approve a buyer only after this is verified.
CREATE TABLE IF NOT EXISTS email_verifications (
    verification_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL UNIQUE,
    token_hash      TEXT NOT NULL,
    expires_at      TEXT NOT NULL,
    verified_at     TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_email_verif_token ON email_verifications (token_hash);

-- 20. The wanted board: what a buyer is looking for --------------------------------
-- Operators see open requests with their own matching stock. Farmers and phone numbers are never shown to buyers.
CREATE TABLE IF NOT EXISTS buyer_requests (
    request_id           INTEGER PRIMARY KEY AUTOINCREMENT,
    buyer_user_id        INTEGER NOT NULL,
    crop_id              INTEGER NOT NULL,
    region_id            INTEGER,                         -- NULL means any county
    volume_kg            REAL NOT NULL CHECK (volume_kg > 0 AND volume_kg <= 1000000),
    max_price_ssp_per_kg REAL CHECK (max_price_ssp_per_kg IS NULL OR max_price_ssp_per_kg > 0),
    needed_by            TEXT NOT NULL,                   -- YYYY-MM-DD
    note                 TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
    status               TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    created_at           TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (buyer_user_id) REFERENCES users(user_id),
    FOREIGN KEY (crop_id)       REFERENCES crops(crop_id),
    FOREIGN KEY (region_id)     REFERENCES geographic_regions(region_id)
);
CREATE INDEX IF NOT EXISTS idx_requests_status ON buyer_requests (status, crop_id);
CREATE INDEX IF NOT EXISTS idx_requests_buyer ON buyer_requests (buyer_user_id);

-- 21. A farmer replied OK to an alert -------------------------------------------
-- One row per alert event. Shown to the cooperative as "farmer confirmed".
CREATE TABLE IF NOT EXISTS alert_acknowledgements (
    event_id        INTEGER PRIMARY KEY,
    farmer_id       INTEGER NOT NULL,
    acknowledged_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (event_id)  REFERENCES alert_events(event_id),
    FOREIGN KEY (farmer_id) REFERENCES farmers(farmer_id)
);

-- 22. Farmers who texted STOP ---------------------------------------------------
-- Every outbound SMS path skips these numbers until the farmer texts START.
CREATE TABLE IF NOT EXISTS sms_optouts (
    farmer_id    INTEGER PRIMARY KEY,
    opted_out_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (farmer_id) REFERENCES farmers(farmer_id)
);

-- 23. A buyer's saved alert: tell me when matching stock is listed ----------------
CREATE TABLE IF NOT EXISTS buyer_watches (
    watch_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    buyer_user_id INTEGER NOT NULL,
    crop_id       INTEGER NOT NULL,
    region_id     INTEGER,                                  -- NULL means any county
    min_volume_kg REAL NOT NULL CHECK (min_volume_kg > 0 AND min_volume_kg <= 1000000),
    last_notified_at TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (buyer_user_id) REFERENCES users(user_id),
    FOREIGN KEY (crop_id)       REFERENCES crops(crop_id),
    FOREIGN KEY (region_id)     REFERENCES geographic_regions(region_id)
);
CREATE INDEX IF NOT EXISTS idx_watches_buyer ON buyer_watches (buyer_user_id);

-- 24. The cooperative's answer to a buyer's offer ---------------------------------
CREATE TABLE IF NOT EXISTS inquiry_decisions (
    inquiry_id INTEGER PRIMARY KEY,
    decision   TEXT NOT NULL CHECK (decision IN ('ACCEPTED', 'DECLINED')),
    reason     TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
    decided_by_user_id INTEGER NOT NULL,
    decided_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (inquiry_id) REFERENCES buyer_inquiries(inquiry_id),
    FOREIGN KEY (decided_by_user_id) REFERENCES users(user_id)
);

-- Farmers who were set to the earlier second language now use Modern Standard Arabic (safe to run again).
UPDATE farmers SET preferred_language = 'ar' WHERE preferred_language = 'jba';
