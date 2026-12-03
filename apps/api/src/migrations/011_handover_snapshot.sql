ALTER TABLE handover_packages ADD COLUMN project_title text;

UPDATE handover_packages h
   SET project_title = p.title
  FROM projects p
 WHERE p.id = h.project_id;

ALTER TABLE handover_packages ALTER COLUMN project_title SET NOT NULL;
