import { buildTree, wouldCreateCycle } from './organization.service';

const rows = [
  { id: 'gm', parentId: null, sortOrder: 0, name: 'Genel Müdürlük' },
  { id: 'ik', parentId: 'gm', sortOrder: 1, name: 'İnsan Kaynakları' },
  { id: 'bt', parentId: 'gm', sortOrder: 0, name: 'Bilgi Teknolojileri' },
  { id: 'yz', parentId: 'bt', sortOrder: 0, name: 'Yazılım' },
];

describe('buildTree', () => {
  it('ağacı sortOrder ile kurar', () => {
    const t = buildTree(rows);
    expect(t).toHaveLength(1);
    expect(t[0].children.map((c: any) => c.id)).toEqual(['bt', 'ik']);
    expect(t[0].children[0].children[0].id).toBe('yz');
  });
});

describe('wouldCreateCycle', () => {
  it('kendi altına taşımayı engeller', () => {
    expect(wouldCreateCycle(rows, 'bt', 'yz')).toBe(true);
    expect(wouldCreateCycle(rows, 'gm', 'yz')).toBe(true);
    expect(wouldCreateCycle(rows, 'bt', 'bt')).toBe(true);
  });
  it('geçerli taşımaya izin verir', () => {
    expect(wouldCreateCycle(rows, 'yz', 'ik')).toBe(false);
    expect(wouldCreateCycle(rows, 'ik', null)).toBe(false);
  });
});
