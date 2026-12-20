-- AB Software Solution ERP v2 - core schema foundation
-- Apply only to a NEW development database after review. Not executed by this commit.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code varchar(30) NOT NULL UNIQUE,
  company_name varchar(200) NOT NULL,
  gstin varchar(15),
  state_code char(2),
  base_currency char(3) NOT NULL DEFAULT 'INR',
  timezone varchar(60) NOT NULL DEFAULT 'Asia/Kolkata',
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Authentication identities are global; company_users scopes each identity to a company.
-- Password credentials must be handled by a dedicated auth provider; no plaintext password column.
CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name varchar(150) NOT NULL,
  email varchar(254) NOT NULL UNIQUE,
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','locked','disabled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id) ON DELETE CASCADE,
  role_name varchar(80) NOT NULL,
  is_system_role boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, role_name),
  -- Composite key lets memberships prove that their role belongs to the same company.
  UNIQUE (company_id, id)
);

CREATE TABLE company_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL,
  employee_code varchar(30),
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id),
  UNIQUE (company_id, employee_code),
  -- Prevent a membership in Company A from being linked to a role owned by Company B.
  FOREIGN KEY (company_id, role_id) REFERENCES roles(company_id, id) ON DELETE RESTRICT
);

CREATE TABLE modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_code varchar(60) NOT NULL UNIQUE,
  module_name varchar(100) NOT NULL
);

CREATE TABLE role_module_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  can_view boolean NOT NULL DEFAULT false,
  can_create boolean NOT NULL DEFAULT false,
  can_edit boolean NOT NULL DEFAULT false,
  can_approve boolean NOT NULL DEFAULT false,
  can_export boolean NOT NULL DEFAULT false,
  UNIQUE (role_id, module_id),
  CHECK (can_create = false OR can_view = true),
  CHECK (can_edit = false OR can_view = true),
  CHECK (can_approve = false OR can_view = true),
  CHECK (can_export = false OR can_view = true)
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  actor_user_id uuid REFERENCES app_users(id),
  event_type varchar(80) NOT NULL,
  entity_type varchar(80) NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_company_users_user ON company_users(user_id, company_id);
CREATE INDEX idx_role_permissions_role ON role_module_permissions(role_id, module_id);
CREATE INDEX idx_audit_company_time ON audit_events(company_id, occurred_at DESC);

INSERT INTO modules(module_code,module_name) VALUES
 ('dashboard','Dashboard'),('inventory','Inventory'),('purchase','Purchase'),
 ('production','Production'),('sales','Sales'),('dispatch','Dispatch & POD'),
 ('quality','Quality Control'),('machines','Machines'),('finance','Finance & Accounts'),
 ('reports','Reports'),('tasks','Daily Tasks'),('masters','Masters'),
 ('user_management','User Management'),('company_settings','Company Settings')
ON CONFLICT (module_code) DO NOTHING;

-- Company isolation policy template. Enable RLS on each company-owned business table
-- when introduced; set app.company_id per transaction after server-side authorization.
-- company_users is accessed only through API queries that bind the authenticated
-- company_id in every membership lookup/write. Do not enable RLS here until the
-- API request transaction middleware sets app.company_id on every connection.
-- Company-owned operational tables must use RLS when their scoped repositories are added.

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_events_scope ON audit_events
  USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
