import {
  ArgumentsHost,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { map } from 'rxjs/operators';
import { instanceToPlain } from 'class-transformer';
import { langFrom, translateBody } from './messages';

/** Translates `message` fields of successful JSON responses for English clients. */
@Injectable()
export class I18nInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    const lang = langFrom(req?.headers?.['accept-language'], req?.query?.lang);
    if (lang === 'fr') return next.handle();
    return next.handle().pipe(
      map((body) => (body && typeof body === 'object' && !Buffer.isBuffer(body)
        ? translateBody(instanceToPlain(body), lang)
        : body)),
    );
  }
}

/** Translates error messages (HttpException) for English clients. */
@Catch(HttpException)
export class I18nExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest();
    const res = ctx.getResponse();
    const lang = langFrom(req?.headers?.['accept-language'], req?.query?.lang);
    const body = exception.getResponse();
    const payload =
      typeof body === 'string'
        ? { statusCode: exception.getStatus(), message: body }
        : body;
    res.status(exception.getStatus()).json(translateBody(payload, lang));
  }
}
