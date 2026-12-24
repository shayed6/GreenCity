-- GreenCity D1 (SQLite) Production Schema (Firebase Auth + D1 Ledger)
-- Currency stored in integer minor units to prevent floating-point drift:
--   coin_cents: 100 = 1.00 coin (e.g., 25 = 0.25 coin)
--   bdt_paisa:  100 = 1.00 BDT  (e.g., 2000 = ৳20.00)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  firebase_uid TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  avatar_url TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'password',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  coin_cents INTEGER NOT NULL DEFAULT 0 CHECK (coin_cents >= 0),
  bdt_paisa INTEGER NOT NULL DEFAULT 0 CHECK (bdt_paisa >= 0),
  checkin_streak INTEGER NOT NULL DEFAULT 0,
  last_checkin_date TEXT,
  quiz_correct_total INTEGER NOT NULL DEFAULT 0,
  is_banned INTEGER NOT NULL DEFAULT 0,
  ban_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coin_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'checkin', 'quiz_reward', 'scratch_reward',
    'tree_plant', 'tree_water', 'tree_harvest',
    'settlement_debit', 'donation_debit',
    'admin_adjustment', 'refund'
  )),
  amount_cents INTEGER NOT NULL,
  balance_after_cents INTEGER NOT NULL,
  ref_type TEXT,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_user_created ON coin_ledger(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bdt_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'settlement_credit', 'recharge_debit', 'recharge_refund',
    'donation_debit', 'admin_adjustment'
  )),
  amount_paisa INTEGER NOT NULL,
  balance_after_paisa INTEGER NOT NULL,
  ref_type TEXT,
  ref_id TEXT,
  idempotency_key TEXT UNIQUE NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_bdt_ledger_user ON bdt_ledger(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL,
  bd_date TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  device_fingerprint TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_activity_user_date ON activity_logs(user_id, activity_type, bd_date);

CREATE TABLE IF NOT EXISTS quiz_questions (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  question_bn TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL CHECK (correct_index >= 0 AND correct_index <= 3),
  explanation_bn TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
  bd_date TEXT NOT NULL,
  selected_index INTEGER NOT NULL,
  is_correct INTEGER NOT NULL,
  reward_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_date ON quiz_attempts(user_id, bd_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_unique_daily ON quiz_attempts(user_id, question_id, bd_date);

CREATE TABLE IF NOT EXISTS scratch_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bd_date TEXT NOT NULL,
  reward_cents INTEGER NOT NULL,
  claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, bd_date)
);

CREATE TABLE IF NOT EXISTS tree_species (
  id TEXT PRIMARY KEY,
  name_bn TEXT NOT NULL,
  emoji TEXT NOT NULL,
  plant_cost_cents INTEGER NOT NULL,
  water_cost_cents INTEGER NOT NULL,
  water_growth_pct INTEGER NOT NULL DEFAULT 15,
  harvest_reward_cents INTEGER NOT NULL,
  description_bn TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS trees (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species_id TEXT NOT NULL REFERENCES tree_species(id),
  name_bn TEXT NOT NULL,
  emoji TEXT NOT NULL,
  location_label TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'BD',
  growth_pct INTEGER NOT NULL DEFAULT 10 CHECK (growth_pct >= 0 AND growth_pct <= 100),
  water_count INTEGER NOT NULL DEFAULT 0,
  last_watered_at TEXT,
  status TEXT NOT NULL DEFAULT 'growing' CHECK (status IN ('growing', 'mature', 'harvested')),
  harvest_reward_cents INTEGER NOT NULL,
  photo_url TEXT,
  planted_at TEXT NOT NULL DEFAULT (datetime('now')),
  harvested_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_trees_user ON trees(user_id, planted_at DESC);

CREATE TABLE IF NOT EXISTS settlements (
  id TEXT PRIMARY KEY,
  month_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coins_converted_cents INTEGER NOT NULL,
  bdt_credited_paisa INTEGER NOT NULL,
  coins_per_bdt INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed')),
  executed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(month_key, user_id)
);

CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operator TEXT NOT NULL CHECK (operator IN ('Grameenphone', 'Robi', 'Banglalink', 'Airtel', 'Teletalk')),
  mobile_number TEXT NOT NULL,
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa >= 2000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  admin_note TEXT,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_redemptions_status ON redemptions(status, created_at DESC);

CREATE TABLE IF NOT EXISTS donation_orgs (
  id TEXT PRIMARY KEY,
  name_bn TEXT NOT NULL,
  category_bn TEXT NOT NULL,
  description_bn TEXT NOT NULL,
  total_received_paisa INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS donations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES donation_orgs(id),
  source TEXT NOT NULL CHECK (source IN ('bdt', 'coin')),
  amount_paisa INTEGER NOT NULL,
  coins_used_cents INTEGER NOT NULL DEFAULT 0,
  receipt_code TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tv_channels (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category_bn TEXT NOT NULL,
  emoji TEXT NOT NULL,
  youtube_embed_url TEXT,
  is_live INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS fraud_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  ip_address TEXT,
  details TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_fraud_resolved ON fraud_events(resolved, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
