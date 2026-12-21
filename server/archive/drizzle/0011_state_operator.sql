-- Keep established base-role constraints and previous staff records intact.
ALTER TABLE dgp_staff_roles ADD COLUMN manage_state INTEGER NOT NULL DEFAULT 0
  CHECK (manage_state IN (0,1) AND (manage_state=0 OR role='Оператор'));
