import { AsyncLocalStorage } from 'node:async_hooks';
import type { DrizzleDatabase } from './database.types';

// Transação da requisição com RLS (ver RlsContextInterceptor); os repositórios a usam sem saber.
const requestTransactionStorage = new AsyncLocalStorage<DrizzleDatabase>();

export function runWithRequestTransaction<T>(
  transaction: DrizzleDatabase,
  work: () => Promise<T>,
): Promise<T> {
  return requestTransactionStorage.run(transaction, work);
}

export function currentRequestTransaction(): DrizzleDatabase | undefined {
  return requestTransactionStorage.getStore();
}
