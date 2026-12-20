-- Grant runtime access to the restricted, non-superuser API role.
-- This role is intentionally not a table owner; FORCE ROW LEVEL SECURITY applies.
GRANT CONNECT ON DATABASE ab_erp TO ab_erp_app;
GRANT USAGE ON SCHEMA public TO ab_erp_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ab_erp_app;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO ab_erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
 GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO ab_erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
 GRANT USAGE,SELECT ON SEQUENCES TO ab_erp_app;
