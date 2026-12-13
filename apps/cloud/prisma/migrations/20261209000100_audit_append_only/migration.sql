-- Audit logs are append-only. Any UPDATE or DELETE is rejected at the database
-- layer, so a compromised application path cannot silently rewrite history.
-- (Tenant hard-deletion must archive/export audit data first; see RESCURE.md.)
CREATE OR REPLACE FUNCTION forgeops_audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only (% rejected)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON "AuditLog";
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION forgeops_audit_log_immutable();

DROP TRIGGER IF EXISTS audit_log_no_truncate ON "AuditLog";
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION forgeops_audit_log_immutable();
