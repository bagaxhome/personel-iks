-- Sicil numarası üretimi için sıra (000001 biçiminde biçimlendirilir)
CREATE SEQUENCE IF NOT EXISTS employee_no_seq START 1;

-- Denetim kaydı yalnızca eklenebilir: UPDATE ve DELETE engellenir.
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs kayıtları değiştirilemez veya silinemez';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
