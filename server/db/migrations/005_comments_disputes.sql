-- Feature 2: comments and dispute flag on expenses.
-- Safe to run more than once.

-- 1. Comments on an expense. Soft delete, same idea as expenses.
CREATE TABLE IF NOT EXISTS expense_comments (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  expense_id BIGINT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id    BIGINT NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_comments_expense_time
  ON expense_comments (expense_id, created_at);

-- 2. Dispute flag. All three columns are NULL when the expense is not disputed.
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS disputed_by     BIGINT REFERENCES users(id);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS disputed_reason TEXT CHECK (disputed_reason IS NULL OR char_length(disputed_reason) <= 300);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS disputed_at     TIMESTAMPTZ;

-- A dispute is either fully set or fully empty.
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_dispute_consistent;
ALTER TABLE expenses
  ADD CONSTRAINT expenses_dispute_consistent
  CHECK ((disputed_by IS NULL) = (disputed_at IS NULL));