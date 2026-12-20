-- Link PPC BOMs and material requirements to the machine assigned to each finished part.
ALTER TABLE ppc_boms ADD COLUMN IF NOT EXISTS machine_id uuid;
ALTER TABLE ppc_plan_lines ADD COLUMN IF NOT EXISTS machine_id uuid;
ALTER TABLE ppc_plan_materials ADD COLUMN IF NOT EXISTS machine_id uuid;
ALTER TABLE ppc_requisition_lines ADD COLUMN IF NOT EXISTS machine_id uuid;

DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ppc_boms_company_machine_fk') THEN
  ALTER TABLE ppc_boms ADD CONSTRAINT ppc_boms_company_machine_fk
   FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ppc_plan_lines_company_machine_fk') THEN
  ALTER TABLE ppc_plan_lines ADD CONSTRAINT ppc_plan_lines_company_machine_fk
   FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ppc_plan_materials_company_machine_fk') THEN
  ALTER TABLE ppc_plan_materials ADD CONSTRAINT ppc_plan_materials_company_machine_fk
   FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ppc_requisition_lines_company_machine_fk') THEN
  ALTER TABLE ppc_requisition_lines ADD CONSTRAINT ppc_requisition_lines_company_machine_fk
   FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id);
 END IF;
END $$;

UPDATE ppc_plan_lines l SET machine_id=b.machine_id
FROM ppc_boms b WHERE b.company_id=l.company_id AND b.id=l.bom_id AND l.machine_id IS NULL AND b.machine_id IS NOT NULL;

ALTER TABLE ppc_plan_materials DROP CONSTRAINT IF EXISTS ppc_plan_materials_company_id_plan_id_material_id_key;
ALTER TABLE ppc_plan_materials ADD CONSTRAINT ppc_plan_materials_machine_unique
 UNIQUE(company_id,plan_id,material_id,machine_id);
ALTER TABLE ppc_requisition_lines DROP CONSTRAINT IF EXISTS ppc_requisition_lines_company_id_requisition_id_material_id_key;
ALTER TABLE ppc_requisition_lines ADD CONSTRAINT ppc_requisition_lines_machine_unique
 UNIQUE(company_id,requisition_id,material_id,machine_id);

CREATE INDEX IF NOT EXISTS ppc_plan_materials_machine_idx ON ppc_plan_materials(company_id,plan_id,machine_id);
CREATE INDEX IF NOT EXISTS ppc_requisition_lines_machine_idx ON ppc_requisition_lines(company_id,requisition_id,machine_id);
