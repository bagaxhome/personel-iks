import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { paginationSchema, roleSchema, userSchema, type PaginationInput } from '@iks/shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ApiPaging, ApiZodBody } from '../../common/http/swagger';
import { ZodPipe } from '../../common/http/zod.pipe';
import { IamService } from './iam.service';

const updateUserSchema = userSchema.partial();

@ApiTags('Kullanıcı ve rol yönetimi')
@ApiBearerAuth()
@Controller()
export class IamController {
  constructor(private readonly iam: IamService) {}

  @Get('permissions')
  @RequirePermission('role:view')
  @ApiOperation({ summary: 'Tanımlı yetkiler (modül + işlem)' })
  permissions() {
    return this.iam.listPermissions();
  }

  @Get('roles')
  @RequirePermission('role:view')
  roles() {
    return this.iam.listRoles();
  }

  @Post('roles')
  @RequirePermission('role:create')
  @ApiZodBody(roleSchema, { name: 'Bordro Uzmanı', code: 'PAYROLL_SPECIALIST', grants: [{ permission: 'employee:view', scope: 'company' }] })
  createRole(@Body(new ZodPipe(roleSchema)) body: z.infer<typeof roleSchema>) {
    return this.iam.createRole(body);
  }

  @Put('roles/:id')
  @RequirePermission('role:update')
  updateRole(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(roleSchema)) body: z.infer<typeof roleSchema>) {
    return this.iam.updateRole(id, body);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @RequirePermission('role:delete')
  async deleteRole(@Param('id', ParseUUIDPipe) id: string) {
    await this.iam.deleteRole(id);
  }

  @Get('users')
  @ApiPaging()
  @RequirePermission('user:view')
  users(@Query(new ZodPipe(paginationSchema)) q: PaginationInput) {
    return this.iam.listUsers(q);
  }

  @Post('users')
  @RequirePermission('user:create')
  @ApiOperation({ summary: 'Kullanıcı oluştur (şifre verilmezse geçici şifre üretilir)' })
  createUser(@Body(new ZodPipe(userSchema)) body: z.infer<typeof userSchema>) {
    return this.iam.createUser(body);
  }

  @Patch('users/:id')
  @RequirePermission('user:update')
  updateUser(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateUserSchema)) body: z.infer<typeof updateUserSchema>, @CurrentUser() actor: AuthUser) {
    return this.iam.updateUser(id, body, actor.id);
  }

  @Post('users/:id/reset-password')
  @RequirePermission('user:update')
  resetPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.iam.resetPassword(id);
  }

  @Post('users/:id/unlock')
  @HttpCode(204)
  @RequirePermission('user:update')
  async unlock(@Param('id', ParseUUIDPipe) id: string) {
    await this.iam.unlock(id);
  }

  @Post('users/:id/reset-2fa')
  @HttpCode(204)
  @RequirePermission('user:update')
  async reset2fa(@Param('id', ParseUUIDPipe) id: string) {
    await this.iam.resetTwoFactor(id);
  }
}
