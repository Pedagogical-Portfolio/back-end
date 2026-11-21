import { isSessionRevoked } from './session-validity';

const CUTOFF = new Date('2026-11-20T12:00:00.500Z');
const CUTOFF_SECONDS = Math.floor(CUTOFF.getTime() / 1000);

describe('isSessionRevoked', () => {
  it('keeps every token while no cutoff was ever set', () => {
    expect(
      isSessionRevoked(1, { status: 'active', tokensValidAfter: null }),
    ).toBe(false);
    expect(
      isSessionRevoked(undefined, { status: 'active', tokensValidAfter: null }),
    ).toBe(false);
  });

  it('revokes a token issued before the cutoff', () => {
    expect(
      isSessionRevoked(CUTOFF_SECONDS - 1, {
        status: 'active',
        tokensValidAfter: CUTOFF,
      }),
    ).toBe(true);
  });

  it('keeps a token issued in the same second as the cutoff or later (the login right after the reset)', () => {
    const state = { status: 'active', tokensValidAfter: CUTOFF };
    expect(isSessionRevoked(CUTOFF_SECONDS, state)).toBe(false);
    expect(isSessionRevoked(CUTOFF_SECONDS + 60, state)).toBe(false);
  });

  it('revokes a token that carries no issue time when a cutoff exists', () => {
    expect(
      isSessionRevoked(undefined, {
        status: 'active',
        tokensValidAfter: CUTOFF,
      }),
    ).toBe(true);
  });

  it('revokes the session of a missing or inactive account', () => {
    expect(isSessionRevoked(CUTOFF_SECONDS, undefined)).toBe(true);
    expect(
      isSessionRevoked(CUTOFF_SECONDS, {
        status: 'inactive',
        tokensValidAfter: null,
      }),
    ).toBe(true);
  });
});
