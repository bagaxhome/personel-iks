import { z } from 'zod';
import {
  BLOOD_TYPES, EDUCATION_LEVELS, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, FAMILY_RELATIONS, GENDERS,
  IDENTITY_TYPES, LANGUAGE_LEVELS, MARITAL_STATUSES, MILITARY_STATUSES, ORG_UNIT_TYPES, PAY_TYPES, keysOf,
} from './enums';
import { isValidForeignId, isValidIban, isValidTckn, isValidTrPhone, normalizeIban } from './validators';

const isoDate = z.coerce.date({ invalid_type_error: 'Geçerli bir tarih girin' });
const optionalText = (max = 200) => z.string().trim().max(max).optional().nullable();
const uuid = z.string().uuid('Geçersiz kimlik');

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Geçerli bir e-posta girin'),
  password: z.string().min(1, 'Şifre zorunludur'),
  totpCode: z.string().regex(/^\d{6}$/, '6 haneli kod girin').optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const passwordSchema = z
  .string()
  .min(10, 'Şifre en az 10 karakter olmalı')
  .regex(/[a-zçğıöşü]/, 'En az bir küçük harf içermeli')
  .regex(/[A-ZÇĞİÖŞÜ]/, 'En az bir büyük harf içermeli')
  .regex(/[0-9]/, 'En az bir rakam içermeli');

export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
  q: z.string().trim().max(100).optional(),
});
export type PaginationInput = z.infer<typeof paginationSchema>;

// ---------- Organizasyon ----------
export const companySchema = z.object({
  title: z.string().trim().min(2).max(200),
  shortName: optionalText(60),
  taxOffice: optionalText(100),
  taxNumber: z.string().regex(/^\d{10}$/, 'Vergi no 10 haneli olmalı').optional().nullable(),
  mersisNo: z.string().regex(/^\d{16}$/, 'MERSİS no 16 haneli olmalı').optional().nullable(),
  sgkWorkplaceNo: optionalText(30),
  address: optionalText(500),
  phone: optionalText(30),
  email: z.string().email().optional().nullable(),
});

export const branchSchema = z.object({
  companyId: uuid,
  name: z.string().trim().min(2).max(150),
  code: z.string().trim().min(1).max(20),
  city: optionalText(60),
  district: optionalText(60),
  address: optionalText(500),
  sgkWorkplaceNo: optionalText(30),
  isHeadquarters: z.boolean().default(false),
});

export const orgUnitSchema = z.object({
  companyId: uuid,
  branchId: uuid.optional().nullable(),
  parentId: uuid.optional().nullable(),
  type: z.enum(keysOf(ORG_UNIT_TYPES)),
  name: z.string().trim().min(2).max(150),
  code: z.string().trim().min(1).max(20),
  managerEmployeeId: uuid.optional().nullable(),
  costCenterId: uuid.optional().nullable(),
  sortOrder: z.number().int().default(0),
});

export const moveOrgUnitSchema = z.object({
  parentId: uuid.nullable(),
  sortOrder: z.number().int().min(0).optional(),
});

export const positionSchema = z.object({
  companyId: uuid,
  title: z.string().trim().min(2).max(150),
  code: z.string().trim().min(1).max(20),
  level: z.number().int().min(0).max(20).optional().nullable(),
  jobDescription: optionalText(5000),
});

export const headcountSlotSchema = z.object({
  orgUnitId: uuid,
  positionId: uuid,
  plannedCount: z.number().int().min(0).max(10000),
  validFrom: isoDate.optional(),
});

export const costCenterSchema = z.object({
  companyId: uuid,
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(2).max(150),
  parentId: uuid.optional().nullable(),
});

// ---------- Personel ----------
const identityFields = z.object({
  identityType: z.enum(keysOf(IDENTITY_TYPES)).default('TCKN'),
  nationalId: z.string().trim().min(5).max(20),
});

export const employeeBaseSchema = z.object({
  employeeNo: z.string().trim().max(20).optional(),
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  identityType: z.enum(keysOf(IDENTITY_TYPES)).default('TCKN'),
  nationalId: z.string().trim().min(5).max(20),
  birthDate: isoDate,
  birthPlace: optionalText(100),
  gender: z.enum(keysOf(GENDERS)),
  maritalStatus: z.enum(keysOf(MARITAL_STATUSES)).optional().nullable(),
  nationality: z.string().trim().length(2).default('TR'),
  bloodType: z.enum(keysOf(BLOOD_TYPES)).optional().nullable(),
  phone: z.string().refine((v) => isValidTrPhone(v), 'Geçerli bir telefon numarası girin').optional().nullable(),
  personalEmail: z.string().email().optional().nullable(),
  workEmail: z.string().email().optional().nullable(),
  address: optionalText(500),
  city: optionalText(60),
  district: optionalText(60),
  sgkNo: optionalText(30),
  hireDate: isoDate,
  seniorityStartDate: isoDate.optional().nullable(),
  employmentType: z.enum(keysOf(EMPLOYMENT_TYPES)),
  status: z.enum(keysOf(EMPLOYEE_STATUSES)).default('ACTIVE'),
  militaryStatus: z.enum(keysOf(MILITARY_STATUSES)).optional().nullable(),
  disabilityDegree: z.number().int().min(0).max(100).optional().nullable(),
  healthNotes: optionalText(2000),
});

export function refineIdentity<T extends z.infer<typeof identityFields>>(v: T, ctx: z.RefinementCtx) {
  if (v.identityType === 'TCKN' && !isValidTckn(v.nationalId)) {
    ctx.addIssue({ code: 'custom', path: ['nationalId'], message: 'Geçersiz T.C. Kimlik Numarası' });
  }
  if (v.identityType === 'FOREIGN_ID' && !isValidForeignId(v.nationalId)) {
    ctx.addIssue({ code: 'custom', path: ['nationalId'], message: 'Geçersiz Yabancı Kimlik Numarası' });
  }
}

export const assignmentSchema = z.object({
  companyId: uuid,
  branchId: uuid,
  orgUnitId: uuid,
  positionId: uuid,
  managerEmployeeId: uuid.optional().nullable(),
  costCenterId: uuid.optional().nullable(),
  validFrom: isoDate,
  changeReason: optionalText(300),
});

export const salarySchema = z.object({
  grossAmount: z.coerce.number().positive().max(100_000_000),
  currency: z.string().length(3).default('TRY'),
  payType: z.enum(keysOf(PAY_TYPES)).default('MONTHLY'),
  validFrom: isoDate,
  reason: optionalText(300),
});

export const createEmployeeSchema = employeeBaseSchema
  .extend({ assignment: assignmentSchema, salary: salarySchema.optional(), createUserAccount: z.boolean().default(true) })
  .superRefine(refineIdentity);
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = employeeBaseSchema.partial().superRefine((v, ctx) => {
  if (v.nationalId !== undefined) refineIdentity({ identityType: v.identityType ?? 'TCKN', nationalId: v.nationalId }, ctx);
});
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const terminateEmployeeSchema = z.object({ terminationDate: isoDate, reason: optionalText(500) });

export const emergencyContactSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  relation: z.string().trim().min(2).max(50),
  phone: z.string().refine((v) => isValidTrPhone(v), 'Geçerli bir telefon numarası girin'),
});

export const educationSchema = z.object({
  level: z.enum(keysOf(EDUCATION_LEVELS)),
  school: z.string().trim().min(2).max(200),
  department: optionalText(200),
  startYear: z.number().int().min(1950).max(2100).optional().nullable(),
  graduationYear: z.number().int().min(1950).max(2100).optional().nullable(),
  isGraduated: z.boolean().default(true),
});

export const certificationSchema = z.object({
  name: z.string().trim().min(2).max(200),
  issuer: optionalText(200),
  issueDate: isoDate.optional().nullable(),
  expiryDate: isoDate.optional().nullable(),
});

export const languageSchema = z.object({
  language: z.string().trim().min(2).max(50),
  level: z.enum(LANGUAGE_LEVELS),
  certificate: optionalText(100),
});

export const drivingLicenseSchema = z.object({
  classes: z.array(z.string()).min(1),
  licenseNo: optionalText(30),
  issueDate: isoDate.optional().nullable(),
  expiryDate: isoDate.optional().nullable(),
});

export const familyMemberSchema = z
  .object({
    relation: z.enum(keysOf(FAMILY_RELATIONS)),
    fullName: z.string().trim().min(2).max(150),
    nationalId: z.string().optional().nullable(),
    birthDate: isoDate.optional().nullable(),
    gender: z.enum(keysOf(GENDERS)).optional().nullable(),
    isWorking: z.boolean().default(false),
    isDependent: z.boolean().default(false),
    hasHealthInsurance: z.boolean().default(false),
    disabilityDegree: z.number().int().min(0).max(100).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.nationalId && !isValidTckn(v.nationalId)) {
      ctx.addIssue({ code: 'custom', path: ['nationalId'], message: 'Geçersiz T.C. Kimlik Numarası' });
    }
  });

export const bankAccountSchema = z.object({
  bankName: z.string().trim().min(2).max(100),
  iban: z
    .string()
    .transform(normalizeIban)
    .refine((v) => isValidIban(v), 'Geçersiz IBAN'),
  isPrimary: z.boolean().default(true),
});

export const employeeListQuerySchema = paginationSchema.extend({
  companyId: uuid.optional(),
  branchId: uuid.optional(),
  orgUnitId: uuid.optional(),
  positionId: uuid.optional(),
  status: z.enum(keysOf(EMPLOYEE_STATUSES)).optional(),
  employmentType: z.enum(keysOf(EMPLOYMENT_TYPES)).optional(),
  gender: z.enum(keysOf(GENDERS)).optional(),
  hiredFrom: isoDate.optional(),
  hiredTo: isoDate.optional(),
  nationalId: z.string().optional(),
});
export type EmployeeListQuery = z.infer<typeof employeeListQuerySchema>;

// ---------- Kimlik & yetki ----------
export const roleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().regex(/^[A-Z_]{2,40}$/, 'Kod büyük harf ve alt çizgi içermeli'),
  description: optionalText(300),
  grants: z.array(
    z.object({ permission: z.string(), scope: z.enum(['own', 'team', 'branch', 'company', 'all']) }),
  ),
});

export const userSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema.optional(),
  employeeId: uuid.optional().nullable(),
  roleIds: z.array(uuid).min(1, 'En az bir rol seçin'),
  isActive: z.boolean().default(true),
});

export const auditQuerySchema = paginationSchema.extend({
  order: z.enum(['asc', 'desc']).default('desc'),
  entity: z.string().optional(),
  entityId: z.string().optional(),
  userId: uuid.optional(),
  action: z.string().optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
