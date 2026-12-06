# SIPED — API

**SIPED** (Sistema Integrado Pedagógico de Educação e Desenvolvimento) é um portfólio pedagógico para a Educação Infantil e os anos iniciais do Ensino Fundamental. Este repositório é a API; a interface web está em [front-end](https://github.com/Pedagogical-Portfolio/front-end). Projeto de TCC, validado com uma escola-piloto.

**Stack:** NestJS 11, TypeScript, Drizzle ORM e PostgreSQL (Supabase em produção). Testes com Jest, Supertest e Playwright.

> Todos os dados que aparecem nos exemplos, nas contas de demonstração e nas imagens são **fictícios**, criados pelo seed (`npm run db:seed`).

## Arquitetura

```mermaid
flowchart LR
  subgraph Cliente
    PWA["PWA React<br/>cache e fila offline"]
  end
  subgraph Render["Render"]
    API["API NestJS"]
  end
  subgraph Supabase["Supabase"]
    PG[("PostgreSQL<br/>RLS por escola e perfil")]
    ST[("Storage<br/>arquivos enviados")]
  end
  PWA -- "HTTPS + JWT" --> API
  API -- "uma transação por requisição<br/>papel restrito app_rls" --> PG
  API -- "chave de serviço<br/>só no servidor" --> ST
```

Cada módulo de `src/` segue as mesmas três camadas:

```mermaid
flowchart LR
  C["Controller<br/>rota, perfis permitidos, DTO e Swagger"] --> S["Service<br/>regras de negócio"] --> R["Repository<br/>consultas Drizzle"] --> D[("PostgreSQL")]
```

- **DTOs** validam a entrada (class-validator) e documentam a API (Swagger), então o contrato com o front-end vem do próprio código.
- **Repositórios** herdam de uma base genérica (CRUD, paginação, filtro por escola e soft delete) e sempre consultam pela transação da requisição.
- **Respostas** seguem o envelope `{ data, meta }`, e todo erro tem o mesmo formato (`code`, `message`, `details`, `requestId`). Toda listagem é paginada.

### Ciclo de uma requisição

```mermaid
sequenceDiagram
  participant C as Cliente
  participant G as Guards
  participant I as Interceptor de RLS
  participant U as Controller → Service → Repository
  participant DB as PostgreSQL
  participant A as Auditoria e resposta

  C->>G: requisição com access token
  G->>DB: conta ativa e sessão ainda válida?
  G->>G: o perfil pode acessar a rota? (@Roles)
  G->>I: segue
  I->>DB: BEGIN, SET LOCAL ROLE app_rls
  I->>DB: grava usuário, perfil e escola da requisição
  I->>U: executa o caso de uso
  U->>DB: consultas na mesma transação (o RLS filtra as linhas)
  U-->>I: resultado
  I->>DB: COMMIT
  I->>A: registra a ação (campos alterados, nunca os valores)
  A-->>C: { data, meta }
```

### Isolamento entre escolas em duas camadas

1. **A API** confere o perfil e a escola que vêm no token.
2. **O banco** aplica *Row Level Security*: dentro da transação, o papel `app_rls` (sem permissão de ignorar o RLS) lê o usuário, o perfil e a escola gravados na requisição, e as políticas de cada tabela só deixam passar as linhas permitidas. Se uma consulta esquecer o filtro de escola, o banco devolve vazio em vez de vazar dado.

Toda tabela tem RLS ligado: o teste `src/database/rls-enabled.spec.ts` falha se uma tabela nova ficar de fora, e `src/database/rls-policies.spec.ts` confere as políticas contra um Postgres de verdade, com contas de escolas e perfis diferentes. Outro teste (`request-transaction.spec.ts`) impede que um repositório leia fora da transação da requisição.

## Modelo de dados

Diagrama simplificado, só com as tabelas centrais. Toda entidade de uma escola guarda o `school_id` diretamente, para o filtro por escola ser simples e uniforme.

```mermaid
erDiagram
  EDUCATION_NETWORK ||--o{ SCHOOL : agrupa
  EDUCATION_NETWORK ||--o{ ASSESSMENT_ACTION : "catálogo de ações"
  SCHOOL ||--o{ USER : tem
  SCHOOL ||--o{ ACADEMIC_YEAR : tem
  ACADEMIC_YEAR ||--|{ ACADEMIC_TERM : "etapas ou bimestres"
  ACADEMIC_YEAR ||--o{ CLASSROOM : tem
  CLASSROOM ||--o{ ENROLLMENT : matricula
  STUDENT ||--o{ ENROLLMENT : "matrícula por ano"
  USER ||--o{ TEACHER_ASSIGNMENT : "professor da turma"
  CLASSROOM ||--o{ TEACHER_ASSIGNMENT : tem
  STUDENT ||--o{ ASSESSMENT_ENTRY : recebe
  ASSESSMENT_ACTION ||--o{ ASSESSMENT_ENTRY : avalia
  ACADEMIC_TERM ||--o{ ASSESSMENT_ENTRY : "em cada período"
  STUDENT ||--o{ ATTENDANCE_RECORD : tem
  CLASSROOM ||--o{ ATTENDANCE_RECORD : chamada
  STUDENT ||--o{ ATTENDANCE_ALERT : gera
  CLASSROOM ||--o{ CLASS_CONTENT : "conteúdo do dia"
  ACADEMIC_TERM ||--o{ REPORT_CYCLE : "prazo de entrega"
  REPORT_CYCLE ||--o{ REPORT_SUBMISSION : recebe
  CLASSROOM ||--o{ REPORT_SUBMISSION : "por turma"
```

Decisões do modelo: o vínculo aluno–turma é uma **matrícula** com datas (e não uma chave fixa), pois muda a cada ano; nada importante é apagado de verdade (a exclusão é por status); e o ano letivo é dividido em **etapas (3)** ou **bimestres (4)**, escolhido na criação.

## Módulos

| Módulo | Função |
|---|---|
| `auth` | Login, renovação de sessão, troca de senha, bloqueio por tentativas |
| `academic-years` | Anos letivos e seus períodos (etapas ou bimestres) |
| `classrooms`, `enrollments`, `teacher-assignments` | Turmas, matrículas e o professor de cada turma |
| `students` | Cadastro de alunos e importação por planilha, com prévia |
| `staff`, `teachers`, `pedagogues`, `principals`, `coordinators` | Contas da equipe e redefinição de senha |
| `assessments` | Avaliação por Campo de Experiência (C, PC, NC ou "Não avaliado") e relatório oficial |
| `attendance` | Chamada diária, grade do mês e alertas de faltas |
| `class-content`, `daily-logs` | Conteúdo diário da turma e diário da rotina da criança |
| `report-cycles`, `report-submissions` | Prazos de relatório por período e entrega e revisão pelos professores |
| `announcements`, `notifications` | Comunicados e avisos dentro do sistema |
| `calendar-events`, `school-calendar` | Calendário da escola e importação por planilha |
| `metrics` | Indicadores para a direção |
| `schools`, `education-networks` | Escolas e identidade institucional (cabeçalho do relatório oficial) |
| `support`, `system-settings`, `health` | Usuários, auditoria e erros do Suporte, modo de manutenção e verificação de saúde |
| `storage` | Arquivos, atrás de uma interface própria (disco local ou Supabase Storage) |

## Perfis

- **Professor:** lê os alunos das próprias turmas, lança frequência, avaliação e conteúdo, e entrega os relatórios.
- **Coordenador:** administra a própria escola (anos letivos, turmas, alunos, equipe, atribuições, calendário e comunicados) e acompanha os relatórios.
- **Diretor:** acompanha a escola e os indicadores, sem ver a avaliação individual de cada aluno.
- **Pedagogo:** acompanha todas as turmas e aprova ou devolve relatórios.
- **Suporte:** equipe técnica, com visão de todas as escolas: usuários e redefinição de senha, auditoria, erros e modo de manutenção.

## Segurança

- Senhas com bcrypt; access token curto e refresh token. A redefinição de senha pelo Suporte ou pela coordenação encerra as sessões abertas da conta.
- **Limite de requisições** por IP e, no login, por conta; e **bloqueio de 15 minutos** depois de 5 senhas erradas, igual para conta existente e inexistente (os valores são configuráveis por variável de ambiente).
- Auditoria de toda escrita relevante e registro de erros por interceptor e filtro globais, sem chamada manual nos casos de uso. O diff de auditoria é estrutural (quais campos mudaram), nunca o conteúdo.
- Upload de arquivos confere o tipo real pelos primeiros bytes, e não só o que o cliente declara.
- Segredos só em variáveis de ambiente; a chave de serviço do Storage nunca vai ao navegador.
- Modo de manutenção por flag no banco (liga e desliga sem deploy) ou por variável de ambiente (bloqueio total).

## Documentação da API

Com a API rodando, o Swagger fica em `http://localhost:3000/api/docs` (desligado em produção).

![Swagger da API](docs/images/swagger.png)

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

# 4. API em http://localhost:3000
npm run start:dev
```

`npm run db:seed` apaga e recria os dados do banco apontado por `DATABASE_URL`. Ele recusa rodar com `NODE_ENV=production`.

### Contas de demonstração

Criadas pelo seed, só para ambiente local e com dados inventados:

| Perfil | E-mail | Senha |
|---|---|---|
| Coordenador | `coordenador@escola-piloto.dev` | `coordinator123` |
| Diretor | `diretor@escola-piloto.dev` | `principal123` |
| Pedagogo | `pedagogo@escola-piloto.dev` | `pedagogue123` |
| Professor | `professor@escola-piloto.dev` | `teacher123` |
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

| Nível | Quantidade | O que cobre |
|---|---|---|
| Unitários | cerca de 460 | Regras de negócio puras, serviços com repositórios simulados e as políticas de RLS no banco |
| Integração | cerca de 190 | Rotas completas (API, regras e Postgres), com contas de perfis e de escolas diferentes |
| Interface | 4 | Fluxos no navegador (Playwright, no repositório do front-end) |

Os testes de unidade e de integração precisam do Postgres do Docker no ar. Os de integração recriam o banco de teste com o seed a cada execução. Na medição de 24/11/2026, os testes de integração cobriram cerca de 79% das linhas do código de produção.

Os testes de interface sobem esta API sozinhos contra o banco de teste, pelo script `npm run ui-test:server`.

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
