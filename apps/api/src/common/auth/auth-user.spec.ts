import { AuthUser, mergeGrants } from './auth-user';

describe('mergeGrants', () => {
  it('aynı yetki için en geniş kapsamı seçer', () => {
    const m = mergeGrants([
      { code: 'employee:view', scope: 'own' },
      { code: 'employee:view', scope: 'team' },
      { code: 'employee:view', scope: 'own' },
      { code: 'organization:view', scope: 'company' },
    ]);
    expect(m.get('employee:view')).toBe('team');
    expect(m.get('organization:view')).toBe('company');
  });
});

describe('AuthUser.can', () => {
  const u = new AuthUser('u', 'a@b.c', 'e', ['X'], new Map([['employee:view', 'team']]), 's');
  it('kapsam karşılaştırması', () => {
    expect(u.can('employee:view')).toBe(true);
    expect(u.can('employee:view', 'team')).toBe(true);
    expect(u.can('employee:view', 'company')).toBe(false);
    expect(u.can('employee:update')).toBe(false);
  });
});
