import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

export async function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix('api', { exclude: [] });
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
    credentials: true,
  });
  app.useBodyParser('json', { limit: '1mb' });
  app.enableShutdownHooks();

  const doc = new DocumentBuilder()
    .setTitle('İKYS API')
    .setDescription('İnsan Kaynakları ve Personel Takip Sistemi — REST API')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, doc));
  return app;
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(), { bufferLogs: false });
  await configureApp(app);
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  Logger.log(`API http://localhost:${port}/api — Swagger: /api/docs`, 'İKYS');
}

if (require.main === module) void bootstrap();
