import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponseEnvelope<T> {
  success: true;
  data: T;
  timestamp: string;
}

@Injectable()
export class ResponseEnvelopeInterceptor<T>
  implements NestInterceptor<T, ApiResponseEnvelope<T> | T>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponseEnvelope<T> | T> {
    const res = context.switchToHttp().getResponse();
    // Skip wrapping binary/file stream responses (CSV/PDF exports)
    const contentType = res.getHeader('Content-Type');
    if (
      typeof contentType === 'string' &&
      (contentType.includes('text/csv') ||
        contentType.includes('application/pdf') ||
        contentType.startsWith('image/'))
    ) {
      return next.handle();
    }
    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === 'object' && 'rawStream' in data) {
          return data;
        }
        return {
          success: true as const,
          data,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
