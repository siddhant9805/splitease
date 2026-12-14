ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_split_type_check;
ALTER TABLE expenses
  ADD CONSTRAINT expenses_split_type_check
  CHECK (split_type IN ('equal','exact','percentage','shares','items'));

CREATE TABLE IF NOT EXISTS expense_items (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  expense_id  BIGINT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  price_paise BIGINT NOT NULL CHECK (price_paise > 0)
);

CREATE TABLE IF NOT EXISTS expense_item_assignments (
  item_id BIGINT NOT NULL REFERENCES expense_items(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id),
  PRIMARY KEY (item_id, user_id)
);

ALTER TABLE expenses ADD COLUMN IF NOT EXISTS extra_paise BIGINT NOT NULL DEFAULT 0 CHECK (extra_paise >= 0);
CREATE INDEX IF NOT EXISTS idx_items_expense ON expense_items (expense_id);