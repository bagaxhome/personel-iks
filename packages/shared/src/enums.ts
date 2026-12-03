export const GENDERS = { MALE: 'Erkek', FEMALE: 'Kadın' } as const;
export const MARITAL_STATUSES = { SINGLE: 'Bekâr', MARRIED: 'Evli', DIVORCED: 'Boşanmış', WIDOWED: 'Dul' } as const;
export const BLOOD_TYPES = {
  A_POS: 'A Rh+', A_NEG: 'A Rh-', B_POS: 'B Rh+', B_NEG: 'B Rh-',
  AB_POS: 'AB Rh+', AB_NEG: 'AB Rh-', O_POS: '0 Rh+', O_NEG: '0 Rh-',
} as const;
export const EMPLOYMENT_TYPES = {
  FULL_TIME: 'Tam zamanlı', PART_TIME: 'Yarı zamanlı', CONTRACT: 'Sözleşmeli', INTERN: 'Stajyer',
} as const;
export const EMPLOYEE_STATUSES = { ACTIVE: 'Aktif', ON_LEAVE: 'İzinli', TERMINATED: 'Ayrıldı' } as const;
export const MILITARY_STATUSES = {
  DONE: 'Yapıldı', EXEMPT: 'Muaf', POSTPONED: 'Tecilli', NOT_APPLICABLE: 'Uygulanmaz',
} as const;
export const IDENTITY_TYPES = { TCKN: 'T.C. Kimlik No', FOREIGN_ID: 'Yabancı Kimlik No', PASSPORT: 'Pasaport' } as const;
export const EDUCATION_LEVELS = {
  PRIMARY: 'İlkokul', MIDDLE: 'Ortaokul', HIGH_SCHOOL: 'Lise', ASSOCIATE: 'Ön lisans',
  BACHELOR: 'Lisans', MASTER: 'Yüksek lisans', DOCTORATE: 'Doktora',
} as const;
export const LANGUAGE_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const FAMILY_RELATIONS = { SPOUSE: 'Eş', CHILD: 'Çocuk', MOTHER: 'Anne', FATHER: 'Baba', OTHER: 'Diğer' } as const;
export const PAY_TYPES = { MONTHLY: 'Aylık', DAILY: 'Günlük', HOURLY: 'Saatlik' } as const;
export const ORG_UNIT_TYPES = { DEPARTMENT: 'Departman', UNIT: 'Birim' } as const;
export const DRIVING_LICENSE_CLASSES = ['M', 'A1', 'A2', 'A', 'B1', 'B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D1', 'D1E', 'D', 'DE', 'F', 'G'] as const;

export type Gender = keyof typeof GENDERS;
export type MaritalStatus = keyof typeof MARITAL_STATUSES;
export type BloodType = keyof typeof BLOOD_TYPES;
export type EmploymentType = keyof typeof EMPLOYMENT_TYPES;
export type EmployeeStatus = keyof typeof EMPLOYEE_STATUSES;
export type MilitaryStatus = keyof typeof MILITARY_STATUSES;
export type IdentityType = keyof typeof IDENTITY_TYPES;
export type EducationLevel = keyof typeof EDUCATION_LEVELS;
export type FamilyRelation = keyof typeof FAMILY_RELATIONS;
export type PayType = keyof typeof PAY_TYPES;
export type OrgUnitType = keyof typeof ORG_UNIT_TYPES;

export const keysOf = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
