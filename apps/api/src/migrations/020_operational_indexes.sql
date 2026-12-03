-- Hot-path indexes and duplicate-invite protection.
DELETE FROM connections a USING connections b
 WHERE a.status = 'invited'
   AND b.status = 'invited'
   AND a.from_id = b.from_id
   AND a.to_id = b.to_id
   AND (a.created_at, a.id) > (b.created_at, b.id);

CREATE UNIQUE INDEX connections_one_pending
  ON connections(from_id, to_id) WHERE status = 'invited';

ALTER TABLE connections
  ADD CONSTRAINT connections_not_self CHECK (from_id <> to_id) NOT VALID;

CREATE INDEX tasks_assignee_due ON tasks(assignee_id, due_date) WHERE status <> 'done';
CREATE INDEX project_participants_account ON project_participants(account_id);
CREATE INDEX memberships_account_created ON memberships(account_id, created_at DESC);
CREATE INDEX memory_participants_account ON memory_participants(account_id);
CREATE INDEX audit_log_created ON audit_log(created_at);
CREATE INDEX handover_successor
  ON handover_packages(successor_department_code)
  WHERE successor_department_code IS NOT NULL;
CREATE INDEX work_items_department_created ON work_items(department_code, created_at);
CREATE INDEX game_rooms_status_created ON game_rooms(status, created_at);
