import { of } from 'rxjs';
import { CallHandler, ExecutionContext, StreamableFile } from '@nestjs/common';
import { ResponseEnvelopeInterceptor } from './response-envelope.interceptor';

describe('ResponseEnvelopeInterceptor', () => {
  const interceptor = new ResponseEnvelopeInterceptor();
  const context = {} as ExecutionContext;

  function handlerFor(value: unknown): CallHandler {
    return { handle: () => of(value) };
  }

  it('wraps a plain value in { data, meta }', (done) => {
    interceptor
      .intercept(context, handlerFor({ status: 'ok' }))
      .subscribe((result) => {
        expect(result).toEqual({ data: { status: 'ok' }, meta: {} });
        done();
      });
  });

  it('passes through a value that already has data/meta', (done) => {
    const paginated = {
      data: [1, 2, 3],
      meta: { page: 1, pageSize: 20, total: 3 },
    };
    interceptor
      .intercept(context, handlerFor(paginated))
      .subscribe((result) => {
        expect(result).toBe(paginated);
        done();
      });
  });

  // StreamableFile não tem data/meta — sem este caso, isEnvelope() cai no
  // else e embrulha o stream num objeto plano, escondendo-o da camada HTTP
  // do Nest que faz o streaming binário (regressão real: só apareceu
  // quando um endpoint passou a devolver arquivo, ver ReportSubmissions).
  it('passes a StreamableFile through untouched', (done) => {
    const file = new StreamableFile(Buffer.from('conteúdo'));
    interceptor.intercept(context, handlerFor(file)).subscribe((result) => {
      expect(result).toBe(file);
      done();
    });
  });
});
