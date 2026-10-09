import { ExecutionContext } from '@nestjs/common';
import {
  accountTracker,
  skipUnlessAccountThrottled,
  ThrottleByAccount,
} from './account-throttler';

const markedHandler = () => undefined;
ThrottleByAccount()(markedHandler);
const plainHandler = () => undefined;

function contextFor(handler: () => void): ExecutionContext {
  return { getHandler: () => handler } as unknown as ExecutionContext;
}

describe('account throttler', () => {
  it('applies only to handlers marked with @ThrottleByAccount', () => {
    expect(skipUnlessAccountThrottled(contextFor(markedHandler))).toBe(false);
    expect(skipUnlessAccountThrottled(contextFor(plainHandler))).toBe(true);
  });

  it('tracks by IP plus the normalized e-mail', () => {
    expect(
      accountTracker({ ip: '10.0.0.1', body: { email: ' Ana@Escola.dev ' } }),
    ).toBe('10.0.0.1:ana@escola.dev');
  });

  it('gives different accounts behind the same IP separate counters', () => {
    const first = accountTracker({
      ip: '10.0.0.1',
      body: { email: 'a@x.dev' },
    });
    const second = accountTracker({
      ip: '10.0.0.1',
      body: { email: 'b@x.dev' },
    });
    expect(first).not.toBe(second);
  });

  it('falls back to the IP alone when the body has no e-mail', () => {
    expect(accountTracker({ ip: '10.0.0.1', body: {} })).toBe('10.0.0.1:');
  });
});
