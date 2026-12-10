-- 1. USERS
CREATE TABLE users (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name             TEXT NOT NULL,
  email            TEXT NOT NULL UNIQUE,
  password_hash    TEXT NOT NULL,
  upi_id           TEXT,
  default_currency TEXT NOT NULL DEFAULT 'INR',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. GROUPS
CREATE TABLE groups (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL DEFAULT 'other'
              CHECK (type IN ('trip','home','couple','other')),
  currency    TEXT NOT NULL DEFAULT 'INR',
  created_by  BIGINT NOT NULL REFERENCES users(id),
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. GROUP_MEMBERS (users aur groups ko jodta hai)
CREATE TABLE group_members (
  group_id  BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   BIGINT NOT NULL REFERENCES users(id),
  role      TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  status    TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','left')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

-- 4. EXPENSES
CREATE TABLE expenses (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id      BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  amount_paise  BIGINT NOT NULL CHECK (amount_paise > 0),
  currency      TEXT NOT NULL DEFAULT 'INR',
  exchange_rate NUMERIC(14,6) NOT NULL DEFAULT 1,
  category      TEXT,
  expense_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  notes         TEXT,
  split_type    TEXT NOT NULL
                CHECK (split_type IN ('equal','exact','percentage','shares','items')),
  created_by    BIGINT NOT NULL REFERENCES users(id),
  is_deleted    BOOLEAN NOT NULL DEFAULT false,
  version       INTEGER NOT NULL DEFAULT 1,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. EXPENSE_PAYERS (kisne kitna diya)
CREATE TABLE expense_payers (
  expense_id        BIGINT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id           BIGINT NOT NULL REFERENCES users(id),
  paid_amount_paise BIGINT NOT NULL CHECK (paid_amount_paise > 0),
  PRIMARY KEY (expense_id, user_id)
);

-- 6. EXPENSE_SPLITS (kis par kitna hissa)
CREATE TABLE expense_splits (
  expense_id        BIGINT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id           BIGINT NOT NULL REFERENCES users(id),
  owed_amount_paise BIGINT NOT NULL CHECK (owed_amount_paise >= 0),
  percentage        NUMERIC(5,2),
  shares            INTEGER,
  PRIMARY KEY (expense_id, user_id)
);

-- 7. SETTLEMENTS (paisa wapas dena)
CREATE TABLE settlements (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id     BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  from_user    BIGINT NOT NULL REFERENCES users(id),
  to_user      BIGINT NOT NULL REFERENCES users(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  method       TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','upi','bank')),
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','confirmed')),
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at TIMESTAMPTZ,
  CHECK (from_user <> to_user)
);

-- INDEXES (searches fast karne ke liye)
CREATE INDEX idx_expenses_group_date ON expenses (group_id, expense_date);
CREATE INDEX idx_group_members_user  ON group_members (user_id);
CREATE INDEX idx_splits_user         ON expense_splits (user_id);
CREATE INDEX idx_payers_user         ON expense_payers (user_id);
CREATE INDEX idx_settlements_group   ON settlements (group_id);