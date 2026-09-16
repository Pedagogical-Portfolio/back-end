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

// Standardizes every successful response as { data, meta } (seção 8.2/9.5).
// Handlers that already return a shaped result (e.g. DrizzleRepository's
// paginated { data, meta }) pass through untouched instead of being
// double-wrapped.
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<Envelope | StreamableFile> {
    return next.handle().pipe(
      map((result: unknown) => {
        // Nest's própria camada HTTP reconhece StreamableFile pelo tipo da
        // instância para fazer streaming binário — embrulhar em {data,meta}
        // esconderia isso do framework e corromperia a resposta (relatório
        // baixado viraria um JSON serializado do stream, não o arquivo).
        if (result instanceof StreamableFile) {
          return result;
        }
        return isEnvelope(result) ? result : { data: result, meta: {} };
      }),
    );
  }
}
