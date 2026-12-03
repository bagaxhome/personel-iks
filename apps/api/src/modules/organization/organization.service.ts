import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  branchSchema, companySchema, costCenterSchema, headcountSlotSchema, moveOrgUnitSchema, orgUnitSchema, positionSchema,
  type PaginationInput,
} from '@iks/shared';
import { z } from 'zod';
import { orderBy, pageArgs, paged } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';

type OrgUnitInput = z.infer<typeof orgUnitSchema>;

export interface OrgTreeNode {
  id: string;
  name: string;
  code: string;
  type: string;
  parentId: string | null;
  branchId: string | null;
  sortOrder: number;
  manager: { id: string; firstName: string; lastName: string } | null;
  employeeCount: number;
  plannedHeadcount: number;
  children: OrgTreeNode[];
}

/** Düz listeyi ağaca çevirir (sortOrder, sonra Türkçe ada göre). */
export function buildTree<T extends { id: string; parentId: string | null; sortOrder: number; name: string }>(rows: T[]) {
  const nodes = new Map<string, T & { children: any[] }>();
  rows.forEach((r) => nodes.set(r.id, { ...r, children: [] }));
  const roots: (T & { children: any[] })[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  }
  const sort = (list: any[]) => {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'));
    list.forEach((c) => sort(c.children));
  };
  sort(roots);
  return roots;
}

/** Yeni ebeveyn, taşınan birimin kendisi veya alt birimi olamaz. */
export function wouldCreateCycle(rows: { id: string; parentId: string | null }[], nodeId: string, newParentId: string | null) {
  if (!newParentId) return false;
  const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));
  let cur: string | null | undefined = newParentId;
  const seen = new Set<string>();
  while (cur) {
    if (cur === nodeId) return true;
    if (seen.has(cur)) return true;
    seen.add(cur);
    cur = parentOf.get(cur);
  }
  return false;
}

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  private get db() {
    return this.prisma.db;
  }

  // ---------- Şirket ----------
  listCompanies() {
    return this.db.company.findMany({ orderBy: { title: 'asc' } });
  }
  async getCompany(id: string) {
    return (await this.db.company.findFirst({ where: { id } })) ?? this.notFound('Şirket');
  }
  createCompany(data: z.infer<typeof companySchema>) {
    return this.db.company.create({ data });
  }
  async updateCompany(id: string, data: Partial<z.infer<typeof companySchema>>) {
    await this.getCompany(id);
    return this.db.company.update({ where: { id }, data });
  }
  async deleteCompany(id: string) {
    await this.getCompany(id);
    if (await this.db.branch.count({ where: { companyId: id } })) throw new ConflictException('Şirkete bağlı şubeler var');
    await this.db.company.delete({ where: { id } });
  }

  // ---------- Şube ----------
  async listBranches(q: PaginationInput & { companyId?: string }) {
    const where = {
      ...(q.companyId ? { companyId: q.companyId } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' as const } }, { code: { contains: q.q, mode: 'insensitive' as const } }, { city: { contains: q.q, mode: 'insensitive' as const } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.branch.findMany({ where, ...pageArgs(q), orderBy: orderBy(q.sort, q.order, ['name', 'code', 'city', 'createdAt'], 'name') }),
      this.db.branch.count({ where }),
    ]);
    return paged(items, total, q);
  }
  async getBranch(id: string) {
    return (await this.db.branch.findFirst({ where: { id } })) ?? this.notFound('Şube');
  }
  async createBranch(data: z.infer<typeof branchSchema>) {
    await this.assertUniqueCode('branch', data.code, { companyId: data.companyId });
    return this.db.branch.create({ data });
  }
  async updateBranch(id: string, data: Partial<z.infer<typeof branchSchema>>) {
    const b = await this.getBranch(id);
    if (data.code && data.code !== b.code) await this.assertUniqueCode('branch', data.code, { companyId: b.companyId });
    return this.db.branch.update({ where: { id }, data });
  }
  async deleteBranch(id: string) {
    await this.getBranch(id);
    if (await this.db.employmentAssignment.count({ where: { branchId: id, validTo: null } })) {
      throw new ConflictException('Şubede aktif çalışan var');
    }
    await this.db.branch.delete({ where: { id } });
  }

  // ---------- Organizasyon birimleri ----------
  listOrgUnits(companyId?: string) {
    return this.db.orgUnit.findMany({
      where: companyId ? { companyId } : {},
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { manager: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async tree(companyId?: string): Promise<OrgTreeNode[]> {
    const units = await this.listOrgUnits(companyId);
    const [counts, planned] = await Promise.all([
      this.db.employmentAssignment.groupBy({ by: ['orgUnitId'], where: { validTo: null, employee: { status: { not: 'TERMINATED' }, deletedAt: null } }, _count: { _all: true } }),
      this.db.headcountSlot.groupBy({ by: ['orgUnitId'], _sum: { plannedCount: true } }),
    ]);
    const countBy = new Map(counts.map((c) => [c.orgUnitId, c._count._all]));
    const plannedBy = new Map(planned.map((p) => [p.orgUnitId, p._sum.plannedCount ?? 0]));
    return buildTree(
      units.map((u) => ({
        id: u.id, name: u.name, code: u.code, type: u.type, parentId: u.parentId, branchId: u.branchId, sortOrder: u.sortOrder,
        manager: u.manager, employeeCount: countBy.get(u.id) ?? 0, plannedHeadcount: plannedBy.get(u.id) ?? 0,
      })),
    ) as OrgTreeNode[];
  }

  async getOrgUnit(id: string) {
    return (await this.db.orgUnit.findFirst({ where: { id }, include: { manager: { select: { id: true, firstName: true, lastName: true } } } })) ?? this.notFound('Birim');
  }

  async createOrgUnit(data: OrgUnitInput) {
    await this.assertUniqueCode('orgUnit', data.code, { companyId: data.companyId });
    if (data.parentId) {
      const parent = await this.getOrgUnit(data.parentId);
      if (parent.companyId !== data.companyId) throw new BadRequestException('Üst birim aynı şirkette olmalı');
    }
    return this.db.orgUnit.create({ data });
  }

  async updateOrgUnit(id: string, data: Partial<OrgUnitInput>) {
    const unit = await this.getOrgUnit(id);
    if (data.code && data.code !== unit.code) await this.assertUniqueCode('orgUnit', data.code, { companyId: unit.companyId });
    if (data.parentId !== undefined && data.parentId !== unit.parentId) return this.moveOrgUnit(id, { parentId: data.parentId ?? null }, data);
    return this.db.orgUnit.update({ where: { id }, data });
  }

  /** Sürükle-bırak: birimi yeni bir üst birimin altına taşır, kardeşler arasında sırayı günceller. */
  async moveOrgUnit(id: string, move: z.infer<typeof moveOrgUnitSchema>, extra: Partial<OrgUnitInput> = {}) {
    const unit = await this.getOrgUnit(id);
    const all = await this.db.orgUnit.findMany({ where: { companyId: unit.companyId }, select: { id: true, parentId: true, sortOrder: true } });
    if (move.parentId && !all.some((u) => u.id === move.parentId)) throw new BadRequestException('Üst birim bulunamadı');
    if (wouldCreateCycle(all, id, move.parentId)) throw new BadRequestException('Bir birim kendi alt birimine taşınamaz');

    const siblings = all
      .filter((u) => u.parentId === move.parentId && u.id !== id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const index = Math.min(move.sortOrder ?? siblings.length, siblings.length);
    siblings.splice(index, 0, { id, parentId: move.parentId, sortOrder: index });
    await this.prisma.raw.$transaction(
      siblings.filter((s) => s.id !== id).map((s) => this.prisma.raw.orgUnit.update({ where: { id: s.id }, data: { sortOrder: siblings.indexOf(s) } })),
    );
    return this.db.orgUnit.update({ where: { id }, data: { ...extra, parentId: move.parentId, sortOrder: index } });
  }

  async deleteOrgUnit(id: string) {
    await this.getOrgUnit(id);
    if (await this.db.orgUnit.count({ where: { parentId: id } })) throw new ConflictException('Önce alt birimleri taşıyın veya silin');
    if (await this.db.employmentAssignment.count({ where: { orgUnitId: id, validTo: null } })) throw new ConflictException('Birimde aktif çalışan var');
    await this.db.headcountSlot.deleteMany({ where: { orgUnitId: id } });
    await this.db.orgUnit.delete({ where: { id } });
  }

  // ---------- Pozisyon ----------
  async listPositions(q: PaginationInput & { companyId?: string }) {
    const where = {
      ...(q.companyId ? { companyId: q.companyId } : {}),
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' as const } }, { code: { contains: q.q, mode: 'insensitive' as const } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.position.findMany({ where, ...pageArgs(q), orderBy: orderBy(q.sort, q.order, ['title', 'code', 'level', 'createdAt'], 'title') }),
      this.db.position.count({ where }),
    ]);
    return paged(items, total, q);
  }
  async getPosition(id: string) {
    return (await this.db.position.findFirst({ where: { id } })) ?? this.notFound('Pozisyon');
  }
  async createPosition(data: z.infer<typeof positionSchema>) {
    await this.assertUniqueCode('position', data.code, { companyId: data.companyId });
    return this.db.position.create({ data });
  }
  async updatePosition(id: string, data: Partial<z.infer<typeof positionSchema>>) {
    const p = await this.getPosition(id);
    if (data.code && data.code !== p.code) await this.assertUniqueCode('position', data.code, { companyId: p.companyId });
    return this.db.position.update({ where: { id }, data });
  }
  async deletePosition(id: string) {
    await this.getPosition(id);
    if (await this.db.employmentAssignment.count({ where: { positionId: id, validTo: null } })) throw new ConflictException('Bu pozisyonda aktif çalışan var');
    await this.db.position.delete({ where: { id } });
  }

  // ---------- Kadro ----------
  /** Kadro listesi: planlanan, dolu (aktif atamalar) ve boş sayılarıyla. */
  async listHeadcount(orgUnitId?: string) {
    const slots = await this.db.headcountSlot.findMany({
      where: orgUnitId ? { orgUnitId } : {},
      include: { orgUnit: { select: { id: true, name: true, code: true } }, position: { select: { id: true, title: true, code: true } } },
      orderBy: [{ orgUnit: { name: 'asc' } }, { position: { title: 'asc' } }],
    });
    const filled = await this.db.employmentAssignment.groupBy({
      by: ['orgUnitId', 'positionId'],
      where: { validTo: null, employee: { status: { not: 'TERMINATED' }, deletedAt: null }, ...(orgUnitId ? { orgUnitId } : {}) },
      _count: { _all: true },
    });
    const key = (o: string, p: string) => `${o}|${p}`;
    const filledBy = new Map(filled.map((f) => [key(f.orgUnitId, f.positionId), f._count._all]));
    return slots.map((s) => {
      const f = filledBy.get(key(s.orgUnitId, s.positionId)) ?? 0;
      return { ...s, filledCount: f, vacantCount: Math.max(0, s.plannedCount - f), overCount: Math.max(0, f - s.plannedCount) };
    });
  }
  async createHeadcount(data: z.infer<typeof headcountSlotSchema>) {
    await this.getOrgUnit(data.orgUnitId);
    await this.getPosition(data.positionId);
    if (await this.db.headcountSlot.findFirst({ where: { orgUnitId: data.orgUnitId, positionId: data.positionId } })) {
      throw new ConflictException('Bu birim ve pozisyon için kadro zaten tanımlı; mevcut kaydı güncelleyin');
    }
    return this.db.headcountSlot.create({ data });
  }
  async updateHeadcount(id: string, data: Partial<z.infer<typeof headcountSlotSchema>>) {
    if (!(await this.db.headcountSlot.findFirst({ where: { id } }))) this.notFound('Kadro');
    return this.db.headcountSlot.update({ where: { id }, data });
  }
  async deleteHeadcount(id: string) {
    if (!(await this.db.headcountSlot.findFirst({ where: { id } }))) this.notFound('Kadro');
    await this.db.headcountSlot.delete({ where: { id } });
  }

  // ---------- Masraf merkezi ----------
  listCostCenters(companyId?: string) {
    return this.db.costCenter.findMany({ where: companyId ? { companyId } : {}, orderBy: { code: 'asc' } });
  }
  async createCostCenter(data: z.infer<typeof costCenterSchema>) {
    await this.assertUniqueCode('costCenter', data.code, { companyId: data.companyId });
    return this.db.costCenter.create({ data });
  }
  async updateCostCenter(id: string, data: Partial<z.infer<typeof costCenterSchema>>) {
    const c = (await this.db.costCenter.findFirst({ where: { id } })) ?? this.notFound('Masraf merkezi');
    if (data.code && data.code !== c.code) await this.assertUniqueCode('costCenter', data.code, { companyId: c.companyId });
    if (data.parentId && wouldCreateCycle(await this.db.costCenter.findMany({ select: { id: true, parentId: true } }), id, data.parentId)) {
      throw new BadRequestException('Masraf merkezi kendi altına taşınamaz');
    }
    return this.db.costCenter.update({ where: { id }, data });
  }
  async deleteCostCenter(id: string) {
    (await this.db.costCenter.findFirst({ where: { id } })) ?? this.notFound('Masraf merkezi');
    if (await this.db.orgUnit.count({ where: { costCenterId: id } })) throw new ConflictException('Masraf merkezi birimlerde kullanılıyor');
    await this.db.costCenter.delete({ where: { id } });
  }

  // ---------- yardımcılar ----------
  private async assertUniqueCode(model: 'branch' | 'orgUnit' | 'position' | 'costCenter', code: string, where: Record<string, unknown>) {
    const found = await (this.db[model] as any).findFirst({ where: { ...where, code } });
    if (found) throw new ConflictException(`"${code}" kodu zaten kullanılıyor`);
  }

  private notFound(what: string): never {
    throw new NotFoundException(`${what} bulunamadı`);
  }
}
