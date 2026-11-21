import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import type {
  SessionState,
  UserRepository,
} from '../../database/repositories/user.repository';
import type { AccessTokenPayload } from '../types/authenticated-user.type';

const ISSUED_AT = 1_800_000_000;
const payload: AccessTokenPayload = {
  sub: 'user-1',
  role: 'teacher',
  schoolId: 'school-1',
  mustChangePassword: false,
  iat: ISSUED_AT,
};

function buildStrategy(state: SessionState | undefined) {
  const findSessionState = jest.fn().mockResolvedValue(state);
  const strategy = new JwtStrategy(
    {
      getOrThrow: jest.fn().mockReturnValue('secret'),
    } as unknown as ConfigService,
    { findSessionState } as unknown as UserRepository,
  );
  return { strategy, findSessionState };
}

describe('JwtStrategy.validate', () => {
  it('accepts a token of an active account with no cutoff', async () => {
    const { strategy, findSessionState } = buildStrategy({
      status: 'active',
      tokensValidAfter: null,
    });

    await expect(strategy.validate(payload)).resolves.toEqual({
      userId: 'user-1',
      role: 'teacher',
      schoolId: 'school-1',
      mustChangePassword: false,
    });
    expect(findSessionState).toHaveBeenCalledWith('user-1');
  });

  it('rejects a token issued before the password was reset', async () => {
    const { strategy } = buildStrategy({
      status: 'active',
      tokensValidAfter: new Date((ISSUED_AT + 10) * 1000),
    });

    await expect(strategy.validate(payload)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('accepts a token issued after the password was reset', async () => {
    const { strategy } = buildStrategy({
      status: 'active',
      tokensValidAfter: new Date((ISSUED_AT - 10) * 1000),
    });

    await expect(strategy.validate(payload)).resolves.toMatchObject({
      userId: 'user-1',
    });
  });

  it('rejects a token of an inactive or missing account', async () => {
    await expect(
      buildStrategy({
        status: 'inactive',
        tokensValidAfter: null,
      }).strategy.validate(payload),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      buildStrategy(undefined).strategy.validate(payload),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
