import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmployeeExcelService } from './employee-excel.service';
import { EMPLOYEE_IMPORT_QUEUE, EmployeeImportProcessor, EmployeeImportScheduler } from './employee-import.queue';
import { EmployeeRecordsService } from './employee-records.service';
import { EmployeeSerializer } from './employee.serializer';
import { EmployeesController } from './employees.controller';
import { EmployeesService } from './employees.service';

const providers = [EmployeesService, EmployeeSerializer, EmployeeRecordsService, EmployeeExcelService, EmployeeImportScheduler];

@Module({})
export class EmployeesModule {
  /** mode=api: HTTP uç noktaları + kuyruğa iş ekleme; mode=worker: kuyruk işleyicisi. */
  static register(opts: { queue: boolean; worker?: boolean }): DynamicModule {
    return {
      module: EmployeesModule,
      imports: [AuthModule, ...(opts.queue ? [BullModule.registerQueue({ name: EMPLOYEE_IMPORT_QUEUE })] : [])],
      controllers: opts.worker ? [] : [EmployeesController],
      providers: [...providers, ...(opts.worker ? [EmployeeImportProcessor] : [])],
      exports: providers,
    };
  }
}
