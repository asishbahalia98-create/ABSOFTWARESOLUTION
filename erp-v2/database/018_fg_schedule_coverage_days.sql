-- FG stock thresholds are schedule-driven; users maintain only coverage days.
ALTER TABLE materials
  ADD COLUMN IF NOT EXISTS minimum_coverage_days integer NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS maximum_coverage_days integer NOT NULL DEFAULT 30;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='materials_fg_coverage_days_check') THEN
    ALTER TABLE materials ADD CONSTRAINT materials_fg_coverage_days_check
      CHECK (minimum_coverage_days >= 0 AND maximum_coverage_days >= minimum_coverage_days);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_fg_schedule_material_month
  ON fg_monthly_schedules(company_id,material_id,schedule_month DESC);
