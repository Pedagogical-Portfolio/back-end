import { SetMetadata } from '@nestjs/common';

export const SKIP_RLS_CONTEXT_KEY = 'skipRlsContext';

// Roda a requisição autenticada como dono das tabelas, sem as políticas de
// RLS. Só para fluxos que precisam, por natureza, tocar dado fora do escopo
// do usuário e cuja validação é inteiramente da aplicação — hoje, o
// Responsável resgatando um código de convite (o convite pertence a uma
// escola à qual ele ainda não está vinculado). Uso deve ser raro e
// justificado no próprio endpoint.
export const SkipRlsContext = () => SetMetadata(SKIP_RLS_CONTEXT_KEY, true);
