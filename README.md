# SIPED — API

API do SIPED (Sistema Integrado Pedagógico de Educação e Desenvolvimento), um portfólio pedagógico para a Educação Infantil e os anos iniciais do Ensino Fundamental. Projeto de TCC, validado com uma escola-piloto.

O front-end fica em outro repositório (`front-end`).

## Stack

NestJS 11, TypeScript, Drizzle ORM e PostgreSQL (Supabase em produção). Testes com Jest e Supertest.

## Como o sistema se organiza

- **Seis perfis:** Professor, Responsável, Coordenador, Diretor, Pedagogo e Suporte. Cada rota declara quais perfis a acessam (`@Roles` e `RolesGuard`).
- **Isolamento entre escolas em duas camadas.** A API confere o perfil e a escola do token, e o banco aplica *Row Level Security*: cada requisição autenticada roda numa transação como o papel restrito `app_rls`, com o usuário em `app.user_id`, `app.role` e `app.school_id` (`RlsContextInterceptor`). As políticas estão nas migrations `0028` e seguintes e são testadas contra um Postgres de verdade.
- **Toda tabela tem RLS ligado.** O teste `src/database/rls-enabled.spec.ts` falha se uma tabela nova ficar de fora.
- **Auditoria e erros** são gravados por um interceptor e um filtro globais, sem chamada manual nos casos de uso. O diff de dados sensíveis é estrutural (quais campos mudaram), nunca o conteúdo.
- **Respostas** seguem o envelope `{ data, meta }` e um contrato de erro único (`code`, `message`, `details`, `requestId`). Toda listagem é paginada.
- **Offline:** registros pedagógicos e conteúdo diário chegam com um `offlineId` gerado no cliente, e a API deduplica o reenvio.
- **Segurança de acesso:** senha com bcrypt, access token curto com refresh token, limite de requisições por IP e por conta, e bloqueio de login por 15 minutos depois de 5 senhas erradas (os valores são configuráveis por variável de ambiente).

Pastas principais de `src/`: um módulo por área (`students`, `attendance`, `assessments`, `report-cycles`, `announcements`, `support`...), `common/` (guards, interceptors, filtros, utilitários), `auth/` e `database/` (schema, repositórios, migrations e seed).

## Como rodar

Requisitos: Node 22 e Docker.

```bash
# 1. Postgres local, na porta 5433
docker compose up -d

# 2. Dependências e variáveis de ambiente
npm install
cp .env.development.example .env      # no Windows: copy .env.development.example .env

# 3. Banco: migrations e dados fictícios
npm run setup                          # db:migrate + db:seed

# 4. API em http://localhost:3000 (Swagger em /api/docs)
npm run start:dev
```

`npm run db:seed` apaga e recria os dados do banco apontado por `DATABASE_URL`. Ele recusa rodar com `NODE_ENV=production`.

### Contas de demonstração

Criadas pelo seed, só para ambiente local:

| Perfil | E-mail | Senha |
|---|---|---|
| Coordenador | `coordenador@escola-piloto.dev` | `coordinator123` |
| Diretor | `diretor@escola-piloto.dev` | `principal123` |
| Pedagogo | `pedagogo@escola-piloto.dev` | `pedagogue123` |
| Professor | `professor@escola-piloto.dev` | `teacher123` |
| Responsável | `responsavel@escola-piloto.dev` | `guardian123` |
| Suporte | `suporte@plataforma.dev` | `support123` |

## Variáveis de ambiente

Os arquivos `.env.example` (produção) e `.env.development.example` (local) listam todas. Nenhuma credencial vai para o repositório.

| Variável | Para quê |
|---|---|
| `DATABASE_URL` | Conexão do aplicativo (em produção, o pooler do Supabase em modo transação) |
| `DATABASE_URL_DIRECT` | Migrations e `pg_dump` |
| `DATABASE_URL_TEST` | Banco só dos testes; precisa ser diferente de `DATABASE_URL` |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Assinatura dos tokens |
| `CORS_ORIGIN` | Origens permitidas, separadas por vírgula, sem barra no final |
| `TRUST_PROXY_HOPS` | Quantos proxies existem na frente da API (Render: 3); em branco localmente |
| `LOGIN_MAX_FAILED_ATTEMPTS`, `LOGIN_LOCKOUT_MINUTES`, `LOGIN_FAILURE_WINDOW_MINUTES` | Bloqueio de login (padrão: 5, 15 e 60) |
| `MAINTENANCE_MODE` | `true` bloqueia tudo, antes de qualquer consulta ao banco |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Armazenamento de arquivos; em branco, usa o disco local (só desenvolvimento) |
| `STORAGE_LOCAL_DIR` | Pasta do armazenamento local |

## Testes

```bash
npm test                                           # unitários (Jest)
npm run test:e2e -- --runInBand --forceExit        # integração: API + Postgres de verdade
npm run test:cov                                   # cobertura
npx eslint "{src,apps,libs,test}/**/*.ts"          # lint (o script `lint` usa --fix)
```

Os testes de unidade e de integração precisam do Postgres do Docker no ar. Os de integração recriam o banco de teste com o seed a cada execução e cobrem as políticas de RLS com contas de escolas diferentes.

Os testes de interface (Playwright) ficam no repositório do front-end e sobem esta API sozinhos contra o banco de teste, pelo script `npm run ui-test:server`.

## Migrations

O schema é definido em TypeScript (`src/database/schema`). Para mudar:

```bash
npm run db:generate    # gera o SQL em src/database/migrations
npm run db:migrate     # aplica
```

Leia o SQL gerado antes de aplicar. Tabela nova precisa ligar `ENABLE ROW LEVEL SECURITY` e criar as próprias políticas na mesma migration, com um caso em `src/database/rls-policies.spec.ts`. A API **não sobe** se houver migration pendente: ela falha informando o nome.

## Deploy

Produção usa Supabase (banco e Storage) e Render (`render.yaml`), ambos em plano gratuito, sem cartão. O deploy automático está desligado de propósito.

1. Faça um `pg_dump` (o plano gratuito do Supabase não tem backup) e aplique as migrations pela sua máquina, com `DATABASE_URL_DIRECT` apontando para o *session pooler* (porta 5432).
2. Na primeira vez, crie a conta de Suporte com `npm run db:bootstrap-support` e carregue os catálogos com `npm run db:seed-reference`. Nunca rode `db:seed` em produção.
3. Faça o *Manual Deploy* no Render. As variáveis secretas são digitadas no painel; os segredos de JWT o Render gera.
4. Depois do backend, faça o deploy do front-end.

`GET /health` é usado como health check e pelo serviço externo que mantém a API acordada (o plano gratuito dorme sem uso). `GET /health/db` faz uma consulta, para o Supabase não pausar o projeto por inatividade.
