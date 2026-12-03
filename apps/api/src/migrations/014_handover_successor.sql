ALTER TABLE handover_packages
  ADD COLUMN successor_department_code text REFERENCES departments(code);
