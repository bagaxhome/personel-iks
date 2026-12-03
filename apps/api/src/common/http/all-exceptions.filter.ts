import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@iks/db';
import type { Response } from 'express';
import { currentContext } from '../context/request-context';

/** Tüm hataları tek biçimde döndürür; iç hata ayrıntısını istemciye sızdırmaz. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Hata');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = currentContext().requestId;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const payload = typeof body === 'string' ? { statusCode: status, message: body } : { statusCode: status, ...(body as object) };
      return res.status(status).json({ ...payload, requestId });
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2025') return res.status(404).json({ statusCode: 404, message: 'Kayıt bulunamadı', requestId });
      if (exception.code === 'P2002') return res.status(409).json({ statusCode: 409, message: 'Bu kayıt zaten mevcut', requestId });
      if (exception.code === 'P2003') return res.status(409).json({ statusCode: 409, message: 'İlişkili kayıt bulunamadı veya kayıt kullanımda', requestId });
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception), requestId);
    return res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ statusCode: 500, message: 'Beklenmeyen bir hata oluştu', requestId });
  }
}
