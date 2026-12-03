import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res,
  StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  assignmentSchema, createEmployeeSchema, employeeListQuerySchema, salarySchema, terminateEmployeeSchema, updateEmployeeSchema,
  type CreateEmployeeInput, type EmployeeListQuery, type UpdateEmployeeInput,
} from '@iks/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { StorageService } from '../../common/storage/storage.service';
import { ApiPaging } from '../../common/http/swagger';
import { ZodPipe } from '../../common/http/zod.pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { EmployeeExcelService } from './employee-excel.service';
import { EmployeeImportScheduler } from './employee-import.queue';
import { EmployeeRecordsService, RECORDS } from './employee-records.service';
import { EmployeesService } from './employees.service';

const id = new ParseUUIDPipe({ exceptionFactory: () => new BadRequestException('Geçersiz kimlik') });
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/** Dosya içeriğinin gerçekten beyan edilen türde olduğunu imza baytlarıyla kontrol eder. */
function sniff(buf: Buffer): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf[0] === 0x50 && buf[1] === 0x4b) return XLSX; // zip (xlsx)
  return null;
}

@ApiTags('Personel')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly records: EmployeeRecordsService,
    private readonly excel: EmployeeExcelService,
    private readonly importer: EmployeeImportScheduler,
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiPaging()
  @RequirePermission('employee:view')
  @ApiOperation({ summary: 'Personel listesi (kapsama göre filtrelenir; arama, filtre, sayfalama, sıralama)' })
  list(@CurrentUser() u: AuthUser, @Query(new ZodPipe(employeeListQuerySchema)) q: EmployeeListQuery) {
    return this.employees.list(u, q);
  }

  @Get('export')
  @RequirePermission('employee:export')
  @ApiOperation({ summary: "Excel'e aktar (liste filtreleriyle)" })
  async export(@CurrentUser() u: AuthUser, @Query(new ZodPipe(employeeListQuerySchema)) q: EmployeeListQuery, @Res({ passthrough: true }) res: Response) {
    const buf = await this.excel.export(u, q);
    res.set({ 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="personel-${new Date().toISOString().slice(0, 10)}.xlsx"` });
    return new StreamableFile(buf);
  }

  @Get('import/template')
  @RequirePermission('employee:import')
  @ApiOperation({ summary: 'İçe aktarma şablonu (xlsx)' })
  async template(@Res({ passthrough: true }) res: Response) {
    res.set({ 'Content-Type': XLSX, 'Content-Disposition': 'attachment; filename="personel-iceaktarma-sablonu.xlsx"' });
    return new StreamableFile(await this.excel.template());
  }

  @Post('import')
  @RequirePermission('employee:import', 'employee:create')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: "Excel'den toplu içe aktarma (arka planda işlenir; durum için GET /employees/import/:jobId)" })
  async import(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Dosya yükleyin');
    if (sniff(file.buffer) !== XLSX) throw new BadRequestException('Yalnızca .xlsx dosyaları kabul edilir');
    return this.importer.schedule(u, file.originalname, file.buffer);
  }

  @Get('import/:jobId')
  @RequirePermission('employee:import')
  async importStatus(@Param('jobId', id) jobId: string, @CurrentUser() u: AuthUser) {
    const job = await this.prisma.raw.importJob.findFirst({ where: { id: jobId, createdById: u.id } });
    if (!job) throw new NotFoundException('İçe aktarma işi bulunamadı');
    return job;
  }

  @Get(':id')
  @RequirePermission('employee:view')
  @ApiOperation({ summary: 'Personel detayı (hassas alanlar alan yetkisine göre açılır/maskelenir)' })
  get(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string) {
    return this.employees.get(u, employeeId);
  }

  @Post()
  @RequirePermission('employee:create')
  @ApiOperation({ summary: 'Personel oluştur (iş ataması, opsiyonel maaş ve self-servis hesabıyla)' })
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createEmployeeSchema)) body: CreateEmployeeInput) {
    return this.employees.create(u, body);
  }

  @Patch(':id')
  @RequirePermission('employee:update')
  update(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Body(new ZodPipe(updateEmployeeSchema)) body: UpdateEmployeeInput) {
    return this.employees.update(u, employeeId, body);
  }

  @Post(':id/terminate')
  @HttpCode(200)
  @RequirePermission('employee:update')
  @ApiOperation({ summary: 'İşten çıkış (temel; ayrıntılı süreç Faz 5)' })
  terminate(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Body(new ZodPipe(terminateEmployeeSchema)) b: z.infer<typeof terminateEmployeeSchema>) {
    return this.employees.terminate(u, employeeId, b.terminationDate, b.reason);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('employee:delete')
  @ApiOperation({ summary: 'Personeli sil (soft delete)' })
  async remove(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string) {
    await this.employees.remove(u, employeeId);
  }

  // ---------- Tarihçe ----------
  @Get(':id/assignments')
  @RequirePermission('employee:view')
  @ApiOperation({ summary: 'Görev/departman/yönetici geçmişi' })
  assignments(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string) {
    return this.employees.assignments(u, employeeId);
  }

  @Post(':id/assignments')
  @RequirePermission('employee:update')
  @ApiOperation({ summary: 'Yeni atama (önceki atama otomatik kapanır)' })
  changeAssignment(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Body(new ZodPipe(assignmentSchema)) b: z.infer<typeof assignmentSchema>) {
    return this.employees.changeAssignment(u, employeeId, b);
  }

  @Get(':id/salaries')
  @RequirePermission('employee:view', 'field:salary:view')
  @ApiOperation({ summary: 'Maaş geçmişi (ayrı yetki gerektirir)' })
  salaries(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string) {
    return this.employees.salaries(u, employeeId);
  }

  @Post(':id/salaries')
  @RequirePermission('field:salary:update')
  changeSalary(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Body(new ZodPipe(salarySchema)) b: z.infer<typeof salarySchema>) {
    return this.employees.changeSalary(u, employeeId, b);
  }

  // ---------- Fotoğraf ----------
  @Post(':id/photo')
  @RequirePermission('employee:update')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  async uploadPhoto(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Dosya yükleyin');
    const type = sniff(file.buffer);
    if (!type || !IMAGE_TYPES[type]) throw new BadRequestException('Yalnızca JPEG, PNG veya WEBP yüklenebilir');
    const key = await this.storage.put(`photos/${employeeId}`, file.buffer, type, IMAGE_TYPES[type]);
    await this.employees.setPhoto(u, employeeId, key);
    return { ok: true };
  }

  @Get(':id/photo')
  @RequirePermission('employee:view')
  async photo(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Res({ passthrough: true }) res: Response) {
    const key = await this.employees.photoKey(u, employeeId);
    const { body, contentType } = await this.storage.get(key);
    res.set({ 'Content-Type': contentType ?? 'image/jpeg', 'Cache-Control': 'private, max-age=300' });
    return new StreamableFile(body);
  }

  // ---------- Alt kayıtlar ----------
  @Get(':id/:resource')
  @ApiParam({ name: 'resource', enum: Object.keys(RECORDS) })
  @RequirePermission('employee:view')
  listRecords(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Param('resource') resource: string) {
    return this.records.list(u, employeeId, resource);
  }

  @Post(':id/:resource')
  @ApiParam({ name: 'resource', enum: Object.keys(RECORDS) })
  @RequirePermission('employee:update')
  createRecord(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Param('resource') resource: string, @Body() body: unknown) {
    return this.records.create(u, employeeId, resource, body);
  }

  @Patch(':id/:resource/:recordId')
  @ApiParam({ name: 'resource', enum: Object.keys(RECORDS) })
  @RequirePermission('employee:update')
  updateRecord(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Param('resource') resource: string, @Param('recordId', id) recordId: string, @Body() body: unknown) {
    return this.records.update(u, employeeId, resource, recordId, body);
  }

  @Delete(':id/:resource/:recordId')
  @HttpCode(204)
  @ApiParam({ name: 'resource', enum: Object.keys(RECORDS) })
  @RequirePermission('employee:update')
  async deleteRecord(@CurrentUser() u: AuthUser, @Param('id', id) employeeId: string, @Param('resource') resource: string, @Param('recordId', id) recordId: string) {
    await this.records.remove(u, employeeId, resource, recordId);
  }
}
