/** Yetki kapsamları: geniş olan dar olanı kapsar. */
export const SCOPES = ['own', 'team', 'branch', 'company', 'all'] as const;
export type PermissionScope = (typeof SCOPES)[number];

export const SCOPE_RANK: Record<PermissionScope, number> = { own: 0, team: 1, branch: 2, company: 3, all: 4 };

export const ACTIONS = ['view', 'create', 'update', 'delete', 'approve', 'export', 'import'] as const;
export type PermissionAction = (typeof ACTIONS)[number];

/** Modül + işlem bazlı yetki tanımları. Kod = "modül:işlem". */
export const PERMISSIONS = {
  // Sistem
  'settings:view': 'Sistem ayarlarını görüntüle',
  'settings:update': 'Sistem ayarlarını düzenle',
  'role:view': 'Rolleri görüntüle',
  'role:create': 'Rol oluştur',
  'role:update': 'Rol düzenle',
  'role:delete': 'Rol sil',
  'user:view': 'Kullanıcıları görüntüle',
  'user:create': 'Kullanıcı oluştur',
  'user:update': 'Kullanıcı düzenle',
  'user:delete': 'Kullanıcı sil',
  'audit:view': 'Denetim kayıtlarını görüntüle',
  // Organizasyon
  'organization:view': 'Organizasyon yapısını görüntüle',
  'organization:create': 'Organizasyon kaydı oluştur',
  'organization:update': 'Organizasyon kaydı düzenle',
  'organization:delete': 'Organizasyon kaydı sil',
  // Personel
  'employee:view': 'Personel görüntüle',
  'employee:create': 'Personel oluştur',
  'employee:update': 'Personel düzenle',
  'employee:delete': 'Personel sil',
  'employee:export': "Personeli Excel'e aktar",
  'employee:import': "Excel'den personel içe aktar",
  // Hassas alanlar (alan bazlı yetkiler)
  'field:salary:view': 'Maaş bilgisini görüntüle',
  'field:salary:update': 'Maaş bilgisini düzenle',
  'field:national-id:view': 'TC kimlik numarasını açık görüntüle',
  'field:bank:view': 'IBAN bilgisini açık görüntüle',
  'field:health:view': 'Sağlık/engellilik bilgisini görüntüle',
  'field:family:view': 'Aile bilgilerini görüntüle',
  // Faz 4 için yer tutucu
  'payroll:view': 'Bordro görüntüle',
} as const;

export type PermissionCode = keyof typeof PERMISSIONS;
export const PERMISSION_CODES = Object.keys(PERMISSIONS) as PermissionCode[];

export const SYSTEM_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  HR_MANAGER: 'HR_MANAGER',
  HR_SPECIALIST: 'HR_SPECIALIST',
  DEPARTMENT_MANAGER: 'DEPARTMENT_MANAGER',
  EMPLOYEE: 'EMPLOYEE',
} as const;
export type SystemRole = keyof typeof SYSTEM_ROLES;

type Grant = [PermissionCode, PermissionScope];

const all = (codes: PermissionCode[], scope: PermissionScope): Grant[] => codes.map((c) => [c, scope]);
const EMPLOYEE_FIELDS: PermissionCode[] = [
  'field:salary:view',
  'field:national-id:view',
  'field:bank:view',
  'field:health:view',
  'field:family:view',
];

/** Hazır rollerin varsayılan yetkileri (admin panelinden değiştirilebilir). */
export const DEFAULT_ROLE_GRANTS: Record<SystemRole, { name: string; description: string; grants: Grant[] }> = {
  SUPER_ADMIN: {
    name: 'Süper Admin',
    description: 'Sistem ayarları, şirket/şube tanımları, rol yönetimi',
    grants: all(PERMISSION_CODES, 'all'),
  },
  HR_MANAGER: {
    name: 'İK Yöneticisi',
    description: 'Tüm personel verileri, bordro, raporlar',
    grants: all(
      [
        'organization:view',
        'organization:create',
        'organization:update',
        'organization:delete',
        'employee:view',
        'employee:create',
        'employee:update',
        'employee:delete',
        'employee:export',
        'employee:import',
        'field:salary:update',
        'audit:view',
        'user:view',
        'user:create',
        'user:update',
        'role:view',
        'payroll:view',
        ...EMPLOYEE_FIELDS,
      ],
      'company',
    ),
  },
  HR_SPECIALIST: {
    name: 'İK Uzmanı',
    description: 'Personel kayıtları, izin ve evrak işlemleri (bordro ve maaş hariç)',
    grants: all(
      [
        'organization:view',
        'employee:view',
        'employee:create',
        'employee:update',
        'employee:export',
        'employee:import',
        'field:national-id:view',
        'field:bank:view',
        'field:health:view',
        'field:family:view',
      ],
      'company',
    ),
  },
  DEPARTMENT_MANAGER: {
    name: 'Departman Yöneticisi',
    description: 'Yalnızca kendi ekibini (tüm alt hiyerarşi) görür, izin/mesai onaylar',
    grants: [['organization:view', 'company'], ['employee:view', 'team'], ['employee:export', 'team']],
  },
  EMPLOYEE: {
    name: 'Çalışan',
    description: 'Kendi bilgileri, izin talebi, bordro görüntüleme',
    grants: [
      ['organization:view', 'company'],
      ['employee:view', 'own'],
      ['field:salary:view', 'own'],
      ['field:national-id:view', 'own'],
      ['field:bank:view', 'own'],
      ['field:health:view', 'own'],
      ['field:family:view', 'own'],
      ['payroll:view', 'own'],
    ],
  },
};

/** Roller için 2FA zorunluluğu (varsayılan karar). */
export const TWO_FACTOR_REQUIRED_ROLES: SystemRole[] = ['SUPER_ADMIN', 'HR_MANAGER'];
