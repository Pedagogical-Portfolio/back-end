import { Inject, Injectable } from '@nestjs/common';
import type { DrizzleDatabase } from './database.types';
import { DATABASE_CONNECTION } from './database.constants';
import { currentRequestTransaction } from './rls-context';

// Ponto único de transação atômica multi-tabela (CLAUDE.md, "Padrões de
// Backend"). Repositórios recebem o `tx` via `withTransaction()` — o
// contrato deles com o resto da aplicação não muda, só passam a operar
// sobre a conexão da transação em vez do pool. Dentro de uma requisição
// autenticada, vira um savepoint da transação da requisição — continua sob
// o mesmo papel restrito e o mesmo contexto de RLS.
@Injectable()
export class TransactionManager {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
  ) {}

  run<T>(work: (tx: DrizzleDatabase) => Promise<T>): Promise<T> {
    const connection = currentRequestTransaction() ?? this.db;
    return connection.transaction((tx) => work(tx as DrizzleDatabase));
  }
}
