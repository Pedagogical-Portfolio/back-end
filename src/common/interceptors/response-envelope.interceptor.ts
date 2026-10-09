import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

interface Envelope {
  data: unknown;
  meta: unknown;
}

function isEnvelope(value: unknown): value is Envelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    'meta' in value
  );
}

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<Envelope | StreamableFile> {
    return next.handle().pipe(
      map((result: unknown) => {
        // StreamableFile passa direto: embrulhar quebraria o streaming binário do Nest.
        if (result instanceof StreamableFile) {
          return result;
        }
        return isEnvelope(result) ? result : { data: result, meta: {} };
      }),
    );
  }
}
