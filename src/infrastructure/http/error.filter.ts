import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { Observability } from '../observability';

@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(private readonly monitoring: Observability) {}
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) {
      res.end();
      return;
    }
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const payload = error instanceof HttpException ? error.getResponse() : { message: 'Erro interno' };
    if (status === 500) this.monitoring.log.error('request.failed');
    if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(status).json({
      ...(typeof payload === 'string' ? { message: payload } : payload),
      statusCode: status,
      code: HttpStatus[status] ?? 'HTTP_ERROR',
      requestId: res.getHeader('x-request-id'),
    });
  }
}
