ALTER TABLE role_module_permissions ADD COLUMN IF NOT EXISTS can_delete boolean NOT NULL DEFAULT false;
ALTER TABLE role_module_permissions DROP CONSTRAINT IF EXISTS role_module_permissions_can_delete_check;
ALTER TABLE role_module_permissions ADD CONSTRAINT role_module_permissions_can_delete_check CHECK(can_delete=false OR can_view=true);
