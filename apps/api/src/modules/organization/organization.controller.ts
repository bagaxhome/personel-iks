import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  branchSchema, companySchema, costCenterSchema, headcountSlotSchema, moveOrgUnitSchema, orgUnitSchema, paginationSchema, positionSchema,
} from '@iks/shared';
import { z } from 'zod';
import { RequirePermission } from '../../common/auth/decorators';
import { ApiPaging } from '../../common/http/swagger';
import { ZodPipe } from '../../common/http/zod.pipe';
import { OrganizationService } from './organization.service';

const listQuery = paginationSchema.extend({ companyId: z.string().uuid().optional() });
const idPipe = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Geçersiz kimlik') });
const optionalUuid = new ZodPipe(z.string().uuid().optional());

@ApiTags('Organizasyon')
@ApiBearerAuth()
@Controller()
export class OrganizationController {
  constructor(private readonly org: OrganizationService) {}

  // Şirketler
  @Get('companies') @RequirePermission('organization:view')
  companies() { return this.org.listCompanies(); }
  @Get('companies/:id') @RequirePermission('organization:view')
  company(@Param('id', idPipe) id: string) { return this.org.getCompany(id); }
  @Post('companies') @RequirePermission('organization:create')
  createCompany(@Body(new ZodPipe(companySchema)) b: z.infer<typeof companySchema>) { return this.org.createCompany(b); }
  @Patch('companies/:id') @RequirePermission('organization:update')
  updateCompany(@Param('id', idPipe) id: string, @Body(new ZodPipe(companySchema.partial())) b: Partial<z.infer<typeof companySchema>>) { return this.org.updateCompany(id, b); }
  @Delete('companies/:id') @HttpCode(204) @RequirePermission('organization:delete')
  async deleteCompany(@Param('id', idPipe) id: string) { await this.org.deleteCompany(id); }

  // Şubeler
  @Get('branches') @ApiPaging() @RequirePermission('organization:view')
  branches(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) { return this.org.listBranches(q); }
  @Get('branches/:id') @RequirePermission('organization:view')
  branch(@Param('id', idPipe) id: string) { return this.org.getBranch(id); }
  @Post('branches') @RequirePermission('organization:create')
  createBranch(@Body(new ZodPipe(branchSchema)) b: z.infer<typeof branchSchema>) { return this.org.createBranch(b); }
  @Patch('branches/:id') @RequirePermission('organization:update')
  updateBranch(@Param('id', idPipe) id: string, @Body(new ZodPipe(branchSchema.partial())) b: Partial<z.infer<typeof branchSchema>>) { return this.org.updateBranch(id, b); }
  @Delete('branches/:id') @HttpCode(204) @RequirePermission('organization:delete')
  async deleteBranch(@Param('id', idPipe) id: string) { await this.org.deleteBranch(id); }

  // Birimler
  @Get('org-units') @ApiQuery({ name: 'companyId', required: false }) @RequirePermission('organization:view')
  orgUnits(@Query('companyId', optionalUuid) companyId?: string) { return this.org.listOrgUnits(companyId); }
  @Get('org-units/tree') @ApiOperation({ summary: 'Organizasyon şeması (ağaç, çalışan ve kadro sayılarıyla)' }) @RequirePermission('organization:view')
  tree(@Query('companyId', optionalUuid) companyId?: string) { return this.org.tree(companyId); }
  @Get('org-units/:id') @RequirePermission('organization:view')
  orgUnit(@Param('id', idPipe) id: string) { return this.org.getOrgUnit(id); }
  @Post('org-units') @RequirePermission('organization:create')
  createOrgUnit(@Body(new ZodPipe(orgUnitSchema)) b: z.infer<typeof orgUnitSchema>) { return this.org.createOrgUnit(b); }
  @Patch('org-units/:id') @RequirePermission('organization:update')
  updateOrgUnit(@Param('id', idPipe) id: string, @Body(new ZodPipe(orgUnitSchema.partial())) b: Partial<z.infer<typeof orgUnitSchema>>) { return this.org.updateOrgUnit(id, b); }
  @Patch('org-units/:id/move') @ApiOperation({ summary: 'Sürükle-bırak taşıma' }) @RequirePermission('organization:update')
  move(@Param('id', idPipe) id: string, @Body(new ZodPipe(moveOrgUnitSchema)) b: z.infer<typeof moveOrgUnitSchema>) { return this.org.moveOrgUnit(id, b); }
  @Delete('org-units/:id') @HttpCode(204) @RequirePermission('organization:delete')
  async deleteOrgUnit(@Param('id', idPipe) id: string) { await this.org.deleteOrgUnit(id); }

  // Pozisyonlar
  @Get('positions') @ApiPaging() @RequirePermission('organization:view')
  positions(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) { return this.org.listPositions(q); }
  @Get('positions/:id') @RequirePermission('organization:view')
  position(@Param('id', idPipe) id: string) { return this.org.getPosition(id); }
  @Post('positions') @RequirePermission('organization:create')
  createPosition(@Body(new ZodPipe(positionSchema)) b: z.infer<typeof positionSchema>) { return this.org.createPosition(b); }
  @Patch('positions/:id') @RequirePermission('organization:update')
  updatePosition(@Param('id', idPipe) id: string, @Body(new ZodPipe(positionSchema.partial())) b: Partial<z.infer<typeof positionSchema>>) { return this.org.updatePosition(id, b); }
  @Delete('positions/:id') @HttpCode(204) @RequirePermission('organization:delete')
  async deletePosition(@Param('id', idPipe) id: string) { await this.org.deletePosition(id); }

  // Kadro
  @Get('headcount-slots') @ApiOperation({ summary: 'Kadro: planlanan / dolu / boş' }) @ApiQuery({ name: 'orgUnitId', required: false }) @RequirePermission('organization:view')
  headcount(@Query('orgUnitId', optionalUuid) orgUnitId?: string) { return this.org.listHeadcount(orgUnitId); }
  @Post('headcount-slots') @RequirePermission('organization:create')
  createHeadcount(@Body(new ZodPipe(headcountSlotSchema)) b: z.infer<typeof headcountSlotSchema>) { return this.org.createHeadcount(b); }
  @Patch('headcount-slots/:id') @RequirePermission('organization:update')
  updateHeadcount(@Param('id', idPipe) id: string, @Body(new ZodPipe(headcountSlotSchema.partial())) b: Partial<z.infer<typeof headcountSlotSchema>>) { return this.org.updateHeadcount(id, b); }
  @Delete('headcount-slots/:id') @HttpCode(204) @RequirePermission('organization:delete')
  async deleteHeadcount(@Param('id', idPipe) id: string) { await this.org.deleteHeadcount(id); }

  // Masraf merkezleri
  @Get('cost-centers') @RequirePermission('organization:view')
  costCenters(@Query('companyId', optionalUuid) companyId?: string) { return this.org.listCostCenters(companyId); }
  @Post('cost-centers') @RequirePermission('organization:create')
  createCostCenter(@Body(new ZodPipe(costCenterSchema)) b: z.infer<typeof costCenterSchema>) { return this.org.createCostCenter(b); }
  @Patch('cost-centers/:id') @RequirePermission('organization:update')
  updateCostCenter(@Param('id', idPipe) id: string, @Body(new ZodPipe(costCenterSchema.partial())) b: Partial<z.infer<typeof costCenterSchema>>) { return this.org.updateCostCenter(id, b); }
  @Delete('cost-centers/:id') @HttpCode(204) @RequirePermission('organization:delete')
  async deleteCostCenter(@Param('id', idPipe) id: string) { await this.org.deleteCostCenter(id); }
}
