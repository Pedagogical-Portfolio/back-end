import { compare } from 'bcryptjs';
import { resetAccountPassword } from './reset-account-password.util';
import type {
  UserRepository,
  User,
} from '../../database/repositories/user.repository';
import type { LoginAttemptRepository } from '../../database/repositories/loginAttempt.repository';

describe('resetAccountPassword', () => {
  const user = {
    id: 'user-1',
    name: 'Fulano de Tal',
    email: 'Fulano@Example.com',
    phone: '(31) 98765-4321',
  } as User;

  function build() {
    const update = jest.fn().mockResolvedValue(undefined);
    const unlock = jest.fn().mockResolvedValue(undefined);
    return {
      update,
      unlock,
      run: () =>
        resetAccountPassword(
          { update } as unknown as UserRepository,
          { unlock } as unknown as LoginAttemptRepository,
          user,
        ),
    };
  }

  it('forces a password change on the next login and never stores the temporary password as text', async () => {
    const { update, run } = build();

    const result = await run();

    const [, values] = update.mock.calls[0] as [
      string,
      { passwordHash: string; mustChangePassword: boolean },
    ];
    expect(values.mustChangePassword).toBe(true);
    expect(values.passwordHash).not.toBe(result.temporaryPassword);
    await expect(
      compare(result.temporaryPassword, values.passwordHash),
    ).resolves.toBe(true);
  });

  it('unlocks the account that was blocked by failed logins, by its normalized e-mail', async () => {
    const { unlock, run } = build();

    await run();

    expect(unlock).toHaveBeenCalledWith('fulano@example.com');
  });

  it('ends the open sessions by stamping the cutoff for tokens issued so far', async () => {
    const { update, run } = build();
    const before = Date.now();

    await run();

    const [, values] = update.mock.calls[0] as [
      string,
      { tokensValidAfter: Date },
    ];
    expect(values.tokensValidAfter.getTime()).toBeGreaterThanOrEqual(before);
    expect(values.tokensValidAfter.getTime()).toBeLessThanOrEqual(Date.now());
  });
});
