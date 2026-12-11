-- settlements me 'rejected' status allow karo
ALTER TABLE settlements DROP CONSTRAINT settlements_status_check;
ALTER TABLE settlements
  ADD CONSTRAINT settlements_status_check CHECK (status IN ('pending','confirmed','rejected'));

-- retry safety ke liye idempotency key
ALTER TABLE settlements ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX uq_settlements_idem
  ON settlements (from_user, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- activity timeline
CREATE TABLE activity_log (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id   BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  actor_id   BIGINT NOT NULL REFERENCES users(id),
  action     TEXT NOT NULL,
  details    JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_activity_group_time ON activity_log (group_id, created_at DESC);