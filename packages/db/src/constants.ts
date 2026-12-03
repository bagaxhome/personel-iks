export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

/** Soft delete uygulanan modeller (deletedAt kolonu olanlar). */
export const SOFT_DELETE_MODELS = new Set([
  'User', 'Role', 'Company', 'Branch', 'OrgUnit', 'Position', 'HeadcountSlot', 'CostCenter',
  'Employee', 'EmergencyContact', 'EmploymentAssignment', 'SalaryRecord', 'Education', 'Certification',
  'EmployeeLanguage', 'DrivingLicense', 'FamilyMember', 'BankAccount',
]);

/** Audit log'a yazılmayan (gürültü/hassas) modeller. */
export const AUDIT_EXCLUDED_MODELS = new Set(['AuditLog', 'LoginAttempt', 'RefreshToken', 'PasswordResetToken', 'ImportJob']);

/** Audit log'da değeri maskelenen alanlar. */
export const AUDIT_MASKED_FIELDS = new Set(['passwordHash', 'totpSecretEnc', 'tokenHash']);
