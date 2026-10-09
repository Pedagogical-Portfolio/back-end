import { Inject, Injectable } from '@nestjs/common';
import type { DrizzleDatabase } from './database.types';
import { DATABASE_CONNECTION } from './database.constants';
import { currentRequestTransaction } from './rls-context';

// Dentro de uma requisição autenticada vira savepoint da transação com RLS.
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
