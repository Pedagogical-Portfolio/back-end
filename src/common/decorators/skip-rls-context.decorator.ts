import { SetMetadata } from '@nestjs/common';

export const SKIP_RLS_CONTEXT_KEY = 'skipRlsContext';

// Sem RLS: só para fluxos validados pela aplicação que tocam dado fora do escopo do usuário.
export const SkipRlsContext = () => SetMetadata(SKIP_RLS_CONTEXT_KEY, true);
