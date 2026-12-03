import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import type { Env } from '../../config/env';
import type { AuthUser } from '../../common/auth/auth-user';
import { requestContext } from '../../common/context/request-context';
import { UserAccessLoader } from '../../common/auth/user-access.loader';
import { StorageService } from '../../common/storage/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmployeeExcelService } from './employee-excel.service';

export const EMPLOYEE_IMPORT_QUEUE = 'employee-import';

interface ImportJobData {
  importJobId: string;
  userId: string;
}

/** İçe aktarma işini kuyruğa koyar; kuyruk kapalıysa (test/geliştirme) aynı süreçte arka planda çalıştırır. */
@Injectable()
export class EmployeeImportScheduler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly excel: EmployeeExcelService,
    private readonly config: ConfigService<Env, true>,
    @Optional() @InjectQueue(EMPLOYEE_IMPORT_QUEUE) private readonly queue?: Queue<ImportJobData>,
  ) {}

  async schedule(user: AuthUser, fileName: string, buffer: Buffer, opts: { inline?: boolean } = {}) {
    const useQueue = this.config.get('QUEUE_ENABLED', { infer: true }) && this.queue && !opts.inline;
    const fileKey = useQueue
      ? await this.storage.put('imports', buffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx')
      : 'inline';
    const job = await this.prisma.raw.importJob.create({ data: { type: 'EMPLOYEE', fileName, fileKey, createdById: user.id } });
    if (useQueue) {
      await this.queue!.add('import', { importJobId: job.id, userId: user.id }, { attempts: 1, removeOnComplete: 100, removeOnFail: 100 });
    } else {
      const ctx = { ...(requestContext.getStore() ?? {}), userId: user.id };
      await requestContext.run(ctx, () => this.excel.processImport(job.id, buffer, user));
    }
    return this.prisma.raw.importJob.findUniqueOrThrow({ where: { id: job.id } });
  }
}

/** Worker sürecinde çalışan işleyici. */
@Processor(EMPLOYEE_IMPORT_QUEUE)
export class EmployeeImportProcessor extends WorkerHost {
  private readonly logger = new Logger(EmployeeImportProcessor.name);

  constructor(
    private readonly storage: StorageService,
    private readonly excel: EmployeeExcelService,
    private readonly loader: UserAccessLoader,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<ImportJobData>) {
    const row = await this.prisma.raw.importJob.findUniqueOrThrow({ where: { id: job.data.importJobId } });
    const user = await this.loader.loadForJob(job.data.userId);
    if (!user) {
      await this.prisma.raw.importJob.update({ where: { id: row.id }, data: { status: 'FAILED', errorReport: [{ row: 0, message: 'Kullanıcı bulunamadı' }] } });
      return;
    }
    const { body } = await this.storage.get(row.fileKey);
    this.logger.log(`İçe aktarma başladı: ${row.fileName}`);
    await requestContext.run({ userId: user.id, requestId: `job-${job.id}` }, () => this.excel.processImport(row.id, body, user));
  }
}
