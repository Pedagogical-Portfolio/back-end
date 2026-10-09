import { AsyncLocalStorage } from 'node:async_hooks';
import type { DrizzleDatabase } from './database.types';

// Transação da requisição autenticada em curso, já com `SET LOCAL ROLE
// app_rls` e o contexto do usuário (`app.user_id`/`app.role`/
// `app.school_id`) aplicados — ver RlsContextInterceptor. Repositórios e o
// TransactionManager usam esta transação quando ela existe, então as
// políticas de RLS valem para toda consulta da requisição sem nenhum
// repositório precisar saber disso.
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
