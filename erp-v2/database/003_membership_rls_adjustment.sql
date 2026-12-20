-- Upgrade helper for an existing AB ERP v2 development database.
-- Membership lookups are company-filtered in API SQL. RLS is enabled on
-- company-owned operational tables only after request-scoped DB context exists.
ALTER TABLE company_users DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_users_scope ON company_users;
