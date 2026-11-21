import {
  BadRequestException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { hash } from 'bcryptjs';
import { AuthService } from './auth.service';
import type {
  UserRepository,
  User,
} from '../database/repositories/user.repository';
import type { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import type { JwtService } from '@nestjs/jwt';
import type { ConfigService } from '@nestjs/config';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from './types/authenticated-user.type';

const SCHOOL_ID = 'school-1';
const USER_ID = 'user-1';
const CURRENT_PASSWORD = 'CurrentPass1!';

async function buildUser(overrides: Partial<User> = {}): Promise<User> {
  return {
    id: USER_ID,
    name: 'Fulano',
    email: 'fulano@example.com',
    phone: null,
    passwordHash: await hash(CURRENT_PASSWORD, 4),
    role: 'coordinator',
    schoolId: SCHOOL_ID,
    status: 'active',
    mustChangePassword: false,
    tokensValidAfter: null,
    createdAt: new Date(),
    ...overrides,
  };
}

interface StoredAttempt {
  email: string;
  failedCount: number;
  lockedUntil: Date | null;
  lastFailedAt: Date;
}

// Banco de brinquedo com a mesma regra do repositório real (a regra SQL é testada no e2e, contra o Postgres).
function fakeLoginAttempts() {
  const rows = new Map<string, StoredAttempt>();
  return {
    rows,
    findByEmail: jest.fn((email: string) => Promise.resolve(rows.get(email))),
    registerFailure: jest.fn(
      (input: {
        email: string;
        now: Date;
        maxFailedAttempts: number;
        lockoutMs: number;
      }) => {
        const failedCount = (rows.get(input.email)?.failedCount ?? 0) + 1;
        const row = {
          email: input.email,
          failedCount,
          lockedUntil:
            failedCount >= input.maxFailedAttempts
              ? new Date(input.now.getTime() + input.lockoutMs)
              : null,
          lastFailedAt: input.now,
        };
        rows.set(input.email, row);
        return Promise.resolve(row);
      },
    ),
    clear: jest.fn((email: string) => {
      rows.delete(email);
      return Promise.resolve();
    }),
  };
}

function buildService(
  user: User | undefined,
  env: Record<string, string> = {},
) {
  const signedPayloads: AccessTokenPayload[] = [];

  const updateMock = jest
    .fn()
    .mockImplementation((_id: string, values: Partial<User>) =>
      Promise.resolve({ ...user, ...values }),
    );
  const findByEmailMock = jest.fn().mockResolvedValue(user);
  const userRepository = {
    findById: jest.fn().mockResolvedValue(user),
    findByEmail: findByEmailMock,
    update: updateMock,
  } as unknown as UserRepository;
  const loginAttempts = fakeLoginAttempts();

  const verifyAsyncMock = jest.fn();
  const jwtService = {
    verifyAsync: verifyAsyncMock,
    signAsync: jest.fn().mockImplementation((payload: AccessTokenPayload) => {
      signedPayloads.push(payload);
      return Promise.resolve(`token-${signedPayloads.length}`);
    }),
  } as unknown as JwtService;

  const configService = {
    getOrThrow: jest.fn().mockReturnValue('secret'),
    get: jest.fn((key: string) => env[key]),
  } as unknown as ConfigService;

  const service = new AuthService(
    userRepository,
    jwtService,
    configService,
    loginAttempts as unknown as LoginAttemptRepository,
  );

  return {
    service,
    updateMock,
    signedPayloads,
    userRepository,
    findByEmailMock,
    verifyAsyncMock,
    loginAttempts,
  };
}

function currentUser(user: User): AuthenticatedUser {
  return {
    userId: user.id,
    role: user.role,
    schoolId: user.schoolId,
    mustChangePassword: user.mustChangePassword,
  };
}

describe('AuthService.issueTokens (via login)', () => {
  it('embeds mustChangePassword in the signed token payload', async () => {
    const user = await buildUser({ mustChangePassword: true });
    const { service, signedPayloads } = buildService(user);

    const tokens = await service.login(user.email, CURRENT_PASSWORD);

    expect(tokens.accessToken).toBeTruthy();
    expect(tokens.refreshToken).toBeTruthy();
    expect(
      signedPayloads.every((payload) => payload.mustChangePassword === true),
    ).toBe(true);
  });
});

describe('AuthService.refresh', () => {
  const ISSUED_AT = 1_800_000_000;

  function refreshTokenOf(
    user: User,
    issuedAt = ISSUED_AT,
  ): AccessTokenPayload {
    return {
      sub: user.id,
      role: user.role,
      schoolId: user.schoolId,
      mustChangePassword: user.mustChangePassword,
      iat: issuedAt,
    };
  }

  it('renews the tokens while no password reset happened after they were issued', async () => {
    const user = await buildUser();
    const { service, verifyAsyncMock } = buildService(user);
    verifyAsyncMock.mockResolvedValue(refreshTokenOf(user));

    await expect(service.refresh('refresh-token')).resolves.toHaveProperty(
      'accessToken',
    );
  });

  it('refuses a refresh token issued before the password was reset', async () => {
    const user = await buildUser({
      tokensValidAfter: new Date((ISSUED_AT + 5) * 1000),
    });
    const { service, verifyAsyncMock } = buildService(user);
    verifyAsyncMock.mockResolvedValue(refreshTokenOf(user));

    await expect(service.refresh('refresh-token')).rejects.toMatchObject({
      status: 401,
    });
  });

  it('accepts a refresh token issued after the password was reset', async () => {
    const user = await buildUser({
      tokensValidAfter: new Date((ISSUED_AT - 5) * 1000),
    });
    const { service, verifyAsyncMock } = buildService(user);
    verifyAsyncMock.mockResolvedValue(refreshTokenOf(user));

    await expect(service.refresh('refresh-token')).resolves.toHaveProperty(
      'refreshToken',
    );
  });
});

describe('AuthService.changePassword', () => {
  it('skips the current-password check on a forced first access (mustChangePassword true)', async () => {
    const user = await buildUser({ mustChangePassword: true });
    const { service, updateMock } = buildService(user);

    const tokens = await service.changePassword(currentUser(user), {
      newPassword: 'BrandNewPass1!',
    });

    expect(tokens.accessToken).toBeTruthy();
    expect(updateMock).toHaveBeenCalledWith(
      user.id,
      expect.objectContaining({ mustChangePassword: false }),
    );
  });

  it('requires currentPassword on a voluntary change (mustChangePassword false)', async () => {
    const user = await buildUser({ mustChangePassword: false });
    const { service, updateMock } = buildService(user);

    await expect(
      service.changePassword(currentUser(user), {
        newPassword: 'BrandNewPass1!',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('rejects a voluntary change with the wrong current password', async () => {
    const user = await buildUser({ mustChangePassword: false });
    const { service, updateMock } = buildService(user);

    await expect(
      service.changePassword(currentUser(user), {
        currentPassword: 'WrongPassword1!',
        newPassword: 'BrandNewPass1!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('on success, stores a new hash, clears the flag, and re-issues tokens with mustChangePassword false', async () => {
    const user = await buildUser({ mustChangePassword: false });
    const { service, updateMock, signedPayloads } = buildService(user);

    await service.changePassword(currentUser(user), {
      currentPassword: CURRENT_PASSWORD,
      newPassword: 'BrandNewPass1!',
    });

    const [, values] = updateMock.mock.calls[0] as [string, Partial<User>];
    expect(values.passwordHash).toBeDefined();
    expect(values.passwordHash).not.toBe(user.passwordHash);
    expect(values.mustChangePassword).toBe(false);
    expect(
      signedPayloads.every((payload) => payload.mustChangePassword === false),
    ).toBe(true);
  });
});

describe('AuthService.login — lockout after repeated failures', () => {
  const EMAIL = 'fulano@example.com';

  // Só a data é congelada: o bcrypt precisa dos timers reais para terminar.
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date('2026-11-20T12:00:00.000Z'),
      doNotFake: [
        'nextTick',
        'setImmediate',
        'clearImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'queueMicrotask',
        'hrtime',
        'performance',
      ],
    });
  });
  afterEach(() => jest.useRealTimers());

  async function failTimes(
    service: AuthService,
    times: number,
    email = EMAIL,
  ): Promise<unknown[]> {
    const outcomes: unknown[] = [];
    for (let attempt = 0; attempt < times; attempt += 1) {
      outcomes.push(
        await service
          .login(email, 'senha-errada')
          .catch((error: unknown) => error),
      );
    }
    return outcomes;
  }

  it('answers "Credenciais inválidas" until the 5th failure, which blocks with the time left', async () => {
    const { service } = buildService(await buildUser());

    const outcomes = await failTimes(service, 5);

    for (const outcome of outcomes.slice(0, 4)) {
      expect(outcome).toBeInstanceOf(UnauthorizedException);
      expect((outcome as Error).message).toBe('Credenciais inválidas');
    }
    const blocked = outcomes[4] as HttpException;
    expect(blocked).toBeInstanceOf(HttpException);
    expect(blocked.getStatus()).toBe(429);
    expect(blocked.getResponse()).toMatchObject({
      code: 'LOGIN_LOCKED',
      message: expect.stringContaining('15 minutos') as string,
      details: [{ field: 'retryAfterSeconds', issue: '900' }],
    });
  });

  it('refuses even the right password while blocked, without looking the account up', async () => {
    const { service, findByEmailMock } = buildService(await buildUser());
    await failTimes(service, 5);
    findByEmailMock.mockClear();

    await expect(service.login(EMAIL, CURRENT_PASSWORD)).rejects.toMatchObject({
      status: 429,
    });
    expect(findByEmailMock).not.toHaveBeenCalled();
  });

  it('counts the minutes down while the block lasts', async () => {
    const { service } = buildService(await buildUser());
    await failTimes(service, 5);

    jest.setSystemTime(new Date('2026-11-20T12:10:00.000Z'));

    const error = await service
      .login(EMAIL, CURRENT_PASSWORD)
      .catch((caught: unknown) => caught);
    expect((error as HttpException).message).toContain('5 minutos');
  });

  it('lets the user in again once the 15 minutes pass, and clears the record', async () => {
    const { service, loginAttempts } = buildService(await buildUser());
    await failTimes(service, 5);

    jest.setSystemTime(new Date('2026-11-20T12:15:01.000Z'));

    await expect(service.login(EMAIL, CURRENT_PASSWORD)).resolves.toMatchObject(
      {
        accessToken: expect.any(String) as string,
      },
    );
    expect(loginAttempts.rows.has(EMAIL)).toBe(false);
  });

  it('resets the counter on a successful login, so failures do not add up across sessions', async () => {
    const { service } = buildService(await buildUser());

    await failTimes(service, 3);
    await service.login(EMAIL, CURRENT_PASSWORD);
    const outcomes = await failTimes(service, 4);

    expect(
      outcomes.every((outcome) => outcome instanceof UnauthorizedException),
    ).toBe(true);
  });

  it('treats an unknown e-mail exactly like a wrong password, blocking it the same way', async () => {
    const { service } = buildService(undefined);

    const outcomes = await failTimes(service, 5, 'ninguem@example.com');

    for (const outcome of outcomes.slice(0, 4)) {
      expect((outcome as Error).message).toBe('Credenciais inválidas');
    }
    expect((outcomes[4] as HttpException).getStatus()).toBe(429);
  });

  it('treats an inactive account like a wrong password too', async () => {
    const { service } = buildService(await buildUser({ status: 'inactive' }));

    const [first] = await failTimes(service, 1);

    expect(first).toBeInstanceOf(UnauthorizedException);
    expect((first as Error).message).toBe('Credenciais inválidas');
  });

  it('keys the block by the normalized e-mail, so changing the letter case does not escape it', async () => {
    const { service, loginAttempts } = buildService(await buildUser());

    await failTimes(service, 3, 'FULANO@Example.com');
    await failTimes(service, 2, '  fulano@example.com ');

    expect(loginAttempts.rows.get(EMAIL)?.failedCount).toBe(5);
    expect(loginAttempts.rows.get(EMAIL)?.lockedUntil).not.toBeNull();
  });

  it('takes the limit and the duration from the environment', async () => {
    const { service } = buildService(await buildUser(), {
      LOGIN_MAX_FAILED_ATTEMPTS: '3',
      LOGIN_LOCKOUT_MINUTES: '1',
    });

    const outcomes = await failTimes(service, 3);

    const blocked = outcomes[2] as HttpException;
    expect(blocked.getStatus()).toBe(429);
    expect(blocked.message).toContain('1 minuto.');
  });

  it('ignores an invalid environment value and keeps the default', async () => {
    const { service } = buildService(await buildUser(), {
      LOGIN_MAX_FAILED_ATTEMPTS: 'abc',
      LOGIN_LOCKOUT_MINUTES: '0',
    });

    const outcomes = await failTimes(service, 5);

    expect((outcomes[3] as Error).message).toBe('Credenciais inválidas');
    expect((outcomes[4] as HttpException).message).toContain('15 minutos');
  });
});
