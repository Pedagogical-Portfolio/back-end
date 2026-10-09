import 'dotenv/config';
import postgres from 'postgres';

class RollbackProbe extends Error {}

describe('Row Level Security (integration)', () => {
  let client: postgres.Sql;

  beforeAll(() => {
    client = postgres(process.env.DATABASE_URL!, {
      max: 1,
      onnotice: () => {},
    });
  });

  afterAll(async () => {
    await client.end();
  });

  // Toda tabela de public precisa de RLS — inclusive as que forem criadas
  // depois. Sem isso, a API REST pública do Supabase (chave anon) lê e grava
  // a tabela inteira.
  it('is enabled on every table of the public schema', async () => {
    const tables = await client<{ tablename: string; rowsecurity: boolean }[]>`
      select tablename, rowsecurity from pg_tables where schemaname = 'public'
    `;

    expect(tables.length).toBeGreaterThan(0);
    expect(
      tables
        .filter((table) => !table.rowsecurity)
        .map((table) => table.tablename),
    ).toEqual([]);
  });

  // Simula um papel como o "anon" do Supabase, até COM permissão de SELECT:
  // sem política nenhuma, o RLS devolve zero linhas. Tudo numa transação
  // desfeita no fim — nem o papel de teste sobra no banco.
  it('returns no rows to a role without its own policy, even with SELECT granted', async () => {
    let schoolsAsOwner: number | null = null;
    let schoolsAsProbe: number | null = null;

    await client
      .begin(async (transaction) => {
        // Garante que a tabela tem linha — "zero" só prova algo assim.
        const [network] = await transaction<{ id: string }[]>`
          insert into education_networks (name) values ('Rede RLS probe') returning id
        `;
        await transaction`
          insert into schools (name, cnpj, network_id)
          values ('Escola RLS probe', '77.777.777/0001-77', ${network.id})
        `;
        const [asOwner] = await transaction<{ total: number }[]>`
          select count(*)::int as total from schools
        `;
        schoolsAsOwner = asOwner.total;

        await transaction`create role rls_probe nologin`;
        await transaction`grant usage on schema public to rls_probe`;
        await transaction`grant select on schools to rls_probe`;
        await transaction`set local role rls_probe`;
        const [asProbe] = await transaction<{ total: number }[]>`
          select count(*)::int as total from schools
        `;
        schoolsAsProbe = asProbe.total;
        throw new RollbackProbe();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackProbe)) throw error;
      });

    expect(schoolsAsOwner).toBeGreaterThan(0);
    expect(schoolsAsProbe).toBe(0);
  });
});
