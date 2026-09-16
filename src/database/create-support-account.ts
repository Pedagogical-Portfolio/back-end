import 'dotenv/config';
import { createInterface } from 'node:readline';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import * as schema from './schema';
import { users } from './schema';
import { PASSWORD_SALT_ROUNDS } from '../common/utils/invite-token.util';

// Script administrativo, separado de propósito de seed.ts (que é
// PROIBIDO em produção — ver a guarda lá). Este é o oposto: existe
// especificamente pra criar, uma única vez, a primeira conta de Suporte
// de um ambiente de produção novo, que nasce limpo (sem dado fictício
// nenhum) — sem ele não haveria como logar e criar o resto pelas telas
// (seção 9.2, "não existe endpoint público de auto-cadastro").
// Rodado manualmente no terminal do host (`npm run db:bootstrap-support`)
// — não faz parte de nenhum pipeline. Ver OPERATIONS.md pra quem roda,
// como, e onde a senha deve ir depois (gerenciador de senhas da equipe,
// nunca texto puro em chat/e-mail).

function question(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.trim());
    }),
  );
}

// readline não tem "modo senha" nativo — muta a escrita no stream de saída
// enquanto o usuário digita, pra a senha nunca aparecer no terminal nem
// ficar num scrollback/gravação de tela.
function questionHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const output = rl as unknown as { _writeToOutput?: (s: string) => void };
    let muted = false;
    output._writeToOutput = (stringToWrite: string) => {
      if (!muted) process.stdout.write(stringToWrite);
    };
    rl.question(prompt, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
    muted = true;
  });
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL não definida (ver .env.example)');
  }

  const client = postgres(connectionString);
  const db = drizzle(client, { schema });

  try {
    const [existingSupport] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.role, 'support'))
      .limit(1);

    if (existingSupport) {
      console.error(
        `Já existe uma conta de Suporte (${existingSupport.email}). ` +
          'Este script só cria a primeira — para criar outra, use a tela ' +
          '"Contas de Suporte" já autenticado como Suporte.',
      );
      process.exit(1);
    }

    console.log('=== Bootstrap da primeira conta de Suporte ===\n');
    const name = await question('Nome completo: ');
    const email = await question('E-mail: ');
    const password = await questionHidden('Senha (não será exibida): ');
    const confirmPassword = await questionHidden('Confirme a senha: ');

    if (!name || !email || !password) {
      console.error('Nome, e-mail e senha são obrigatórios.');
      process.exit(1);
    }
    if (password !== confirmPassword) {
      console.error('As senhas não coincidem.');
      process.exit(1);
    }

    const passwordHash = await hash(password, PASSWORD_SALT_ROUNDS);
    const [created] = await db
      .insert(users)
      .values({
        name,
        email,
        passwordHash,
        role: 'support',
        schoolId: null,
      })
      .returning({ id: users.id, email: users.email });

    console.log(
      `\nConta de Suporte criada: ${created.email} (id ${created.id}).`,
    );
    console.log(
      'Guarde a senha no gerenciador de senhas da equipe agora — ela não fica salva em lugar nenhum além do hash no banco.',
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
