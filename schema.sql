-- 3x5 Matrix MLM PostgreSQL Schema (Neon.tech compatible)
-- Run this in Neon.tech SQL Editor or via `npm run db:init`

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users table (3x5 matrix nodes)
CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE,
  telegram_username VARCHAR(64),
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(32) NOT NULL UNIQUE,
  payout_card VARCHAR(32) NOT NULL DEFAULT '',
  payout_card_holder VARCHAR(120) NOT NULL DEFAULT '',
  referral_code VARCHAR(24) NOT NULL UNIQUE,
  curator_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
  direct_count SMALLINT NOT NULL DEFAULT 0 CHECK (direct_count >= 0 AND direct_count <= 3),
  current_level SMALLINT NOT NULL DEFAULT 0 CHECK (current_level >= 0 AND current_level <= 5),
  total_earned BIGINT NOT NULL DEFAULT 0,
  total_spent BIGINT NOT NULL DEFAULT 0,
  is_root_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_curator_id ON users(curator_id);
CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);
CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id);

-- 2. Level configuration table (5 sequential levels)
CREATE TABLE IF NOT EXISTS levels (
  level SMALLINT PRIMARY KEY CHECK (level BETWEEN 1 AND 5),
  name VARCHAR(64) NOT NULL,
  price_uzs BIGINT NOT NULL CHECK (price_uzs > 0),
  description TEXT NOT NULL DEFAULT ''
);

INSERT INTO levels (level, name, price_uzs, description) VALUES
  (1, '1-daraja (Start)', 200000, 'To''lov to''g''ridan-to''g''ri 1-pog''ona kuratoriga ketadi'),
  (2, '2-daraja (Bronze)', 300000, 'To''lov 2-pog''ona yuqoridagi kuratorga ketadi'),
  (3, '3-daraja (Silver)', 1300000, 'To''lov 3-pog''ona yuqoridagi kuratorga ketadi'),
  (4, '4-daraja (Gold)', 17000000, 'To''lov 4-pog''ona yuqoridagi kuratorga ketadi'),
  (5, '5-daraja (Diamond)', 70000000, 'To''lov 5-pog''ona yuqoridagi kuratorga ketadi')
ON CONFLICT (level) DO UPDATE SET
  name = EXCLUDED.name,
  price_uzs = EXCLUDED.price_uzs,
  description = EXCLUDED.description;

-- 3. Level upgrade orders & payment confirmations
CREATE TABLE IF NOT EXISTS level_orders (
  id BIGSERIAL PRIMARY KEY,
  buyer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  target_level SMALLINT NOT NULL CHECK (target_level BETWEEN 1 AND 5),
  amount_uzs BIGINT NOT NULL CHECK (amount_uzs > 0),
  routed_to_admin BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  payment_note TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  approved_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_level_orders_buyer ON level_orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_level_orders_recipient ON level_orders(recipient_id);
CREATE INDEX IF NOT EXISTS idx_level_orders_status ON level_orders(status);

-- 4. Completed payout / transaction ledger
CREATE TABLE IF NOT EXISTS transactions (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT UNIQUE REFERENCES level_orders(id) ON DELETE CASCADE,
  from_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  level SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 5),
  amount_uzs BIGINT NOT NULL CHECK (amount_uzs > 0),
  routed_to_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_to_user ON transactions(to_user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_from_user ON transactions(from_user_id);

-- 5. Web <-> Telegram one-time auth sessions
CREATE TABLE IF NOT EXISTS telegram_auth_sessions (
  token VARCHAR(64) PRIMARY KEY,
  action VARCHAR(20) NOT NULL CHECK (action IN ('register', 'login')),
  referral_code VARCHAR(24),
  user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'expired')),
  jwt_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes')
);

-- 6. Bot pending contact registrations (survives server restarts)
CREATE TABLE IF NOT EXISTS bot_pending_registrations (
  telegram_id BIGINT PRIMARY KEY,
  referral_code VARCHAR(24) NOT NULL,
  session_token VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 minutes')
);

-- 7. Team join / partner matching requests ("Yangi jamoa topish")
CREATE TABLE IF NOT EXISTS team_join_requests (
  id BIGSERIAL PRIMARY KEY,
  requester_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_team_req_target ON team_join_requests(target_id, status);
CREATE INDEX IF NOT EXISTS idx_team_req_requester ON team_join_requests(requester_id, status);

-- 7. Platform settings (payment card, instructions, etc.)
CREATE TABLE IF NOT EXISTS settings (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO settings (key, value) VALUES
  ('payment_card_number', '8600 0000 0000 0000'),
  ('payment_card_holder', 'BOSH ADMIN'),
  ('payment_instructions', 'To''lovni ko''rsatilgan karta raqamiga o''tkazing va chek izohiga telefon raqamingizni yozing.')
ON CONFLICT (key) DO NOTHING;

-- 7. Database function: get_curator_for_level(user_id, target_level)
-- Walks up `target_level` steps via curator_id. If the chain ends (NULL), returns the Root Admin id.
CREATE OR REPLACE FUNCTION get_curator_for_level(p_user_id BIGINT, p_level SMALLINT)
RETURNS BIGINT AS $$
DECLARE
  v_curr BIGINT := p_user_id;
  v_step INT := 0;
  v_admin_id BIGINT;
BEGIN
  SELECT id INTO v_admin_id FROM users WHERE is_root_admin = TRUE ORDER BY id ASC LIMIT 1;

  IF p_level < 1 OR p_level > 5 THEN
    RETURN v_admin_id;
  END IF;

  WHILE v_step < p_level LOOP
    SELECT curator_id INTO v_curr FROM users WHERE id = v_curr;
    IF v_curr IS NULL THEN
      RETURN v_admin_id;
    END IF;
    v_step := v_step + 1;
  END LOOP;

  RETURN COALESCE(v_curr, v_admin_id);
END;
$$ LANGUAGE plpgsql STABLE;
