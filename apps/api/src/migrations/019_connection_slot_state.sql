-- One confirmed time per connection. Clean historical duplicates first so the
-- partial unique index can be created on databases that hit the old bug.
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY connection_id ORDER BY created_at, id) AS rn
    FROM connection_slots
   WHERE status = 'confirmed'
)
UPDATE connection_slots
   SET status = 'declined'
 WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

CREATE UNIQUE INDEX connection_slots_one_confirmed
  ON connection_slots(connection_id)
  WHERE status = 'confirmed';
