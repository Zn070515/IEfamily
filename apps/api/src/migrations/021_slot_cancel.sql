ALTER TABLE connection_slots DROP CONSTRAINT connection_slots_status_check;
ALTER TABLE connection_slots ADD CONSTRAINT connection_slots_status_check
  CHECK (status IN ('proposed', 'confirmed', 'declined', 'cancelled'));
