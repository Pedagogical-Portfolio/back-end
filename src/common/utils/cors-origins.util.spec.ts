import { parseCorsOrigins } from './cors-origins.util';

describe('parseCorsOrigins', () => {
  it('falls back to the local frontend when unset or blank', () => {
    expect(parseCorsOrigins(undefined)).toEqual(['http://localhost:5173']);
    expect(parseCorsOrigins('  ,  ')).toEqual(['http://localhost:5173']);
  });

  it('accepts a comma-separated list of origins', () => {
    expect(
      parseCorsOrigins(
        'https://portfolio.vercel.app, https://portfolio-git-main-equipe.vercel.app',
      ),
    ).toEqual([
      'https://portfolio.vercel.app',
      'https://portfolio-git-main-equipe.vercel.app',
    ]);
  });

  it('drops trailing slashes, which the browser never sends in Origin', () => {
    expect(parseCorsOrigins('https://portfolio.vercel.app/')).toEqual([
      'https://portfolio.vercel.app',
    ]);
  });
});
