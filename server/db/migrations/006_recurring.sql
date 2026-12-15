-- Feature 3: recurring expenses (equal split, single payer).
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS recurring_expenses (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id       BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title          TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  amount_paise   BIGINT NOT NULL CHECK (amount_paise > 0),
  category       TEXT CHECK (category IS NULL OR char_length(category) <= 30),
  notes          TEXT CHECK (notes IS NULL OR char_length(notes) <= 300),
  paid_by        BIGINT NOT NULL REFERENCES users(id),
  participants   BIGINT[] NOT NULL CHECK (cardinality(participants) >= 1),
  frequency      TEXT NOT NULL CHECK (frequency IN ('weekly', 'monthly')),
  anchor_day     SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
  next_run_date  DATE NOT NULL,
  is_active      BOOLEAN NOT NULL DEFAULT true,
  created_by     BIGINT NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_run_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_recurring_due
  ON recurring_expenses (next_run_date) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_recurring_group
  ON recurring_expenses (group_id);

-- Link each generated expense to its template and the date it was generated for.
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS recurring_id  BIGINT REFERENCES recurring_expenses(id) ON DELETE SET NULL;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS recurring_for DATE;

-- Safety net: the same template can never create two expenses for the same date,
-- even if the runner is triggered twice at the same moment.
CREATE UNIQUE INDEX IF NOT EXISTS uq_expense_recurring_once
  ON expenses (recurring_id, recurring_for) WHERE recurring_id IS NOT NULL;