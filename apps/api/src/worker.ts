import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule.register());
  app.enableShutdownHooks();
  Logger.log('Arka plan işleri çalışıyor', 'İKYS Worker');
}

void bootstrap();
