-- Faster expense lists, counts and balance sums: only live (not deleted) rows, already in list order.
CREATE INDEX IF NOT EXISTS idx_expenses_group_live
  ON expenses (group_id, expense_date DESC, id DESC)
  WHERE is_deleted = false;

-- Balances and the settlement list always filter by group and status.
CREATE INDEX IF NOT EXISTS idx_settlements_group_status
  ON settlements (group_id, status);