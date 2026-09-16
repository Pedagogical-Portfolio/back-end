import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import { AuthService } from './auth.service';
import type {
  UserRepository,
  User,
} from '../database/repositories/user.repository';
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
    createdAt: new Date(),
    ...overrides,
  };
}

function buildService(user: User) {
  const signedPayloads: AccessTokenPayload[] = [];

  const updateMock = jest
    .fn()
    .mockImplementation((_id: string, values: Partial<User>) =>
      Promise.resolve({ ...user, ...values }),
    );
  const userRepository = {
    findById: jest.fn().mockResolvedValue(user),
    findByEmail: jest.fn().mockResolvedValue(user),
    update: updateMock,
  } as unknown as UserRepository;

  const jwtService = {
    signAsync: jest.fn().mockImplementation((payload: AccessTokenPayload) => {
      signedPayloads.push(payload);
      return Promise.resolve(`token-${signedPayloads.length}`);
    }),
  } as unknown as JwtService;

  const configService = {
    getOrThrow: jest.fn().mockReturnValue('secret'),
  } as unknown as ConfigService;

  const service = new AuthService(userRepository, jwtService, configService);

  return { service, updateMock, signedPayloads };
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
