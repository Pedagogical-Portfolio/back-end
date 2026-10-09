import { parseTrustProxyHops } from './trust-proxy.util';

describe('parseTrustProxyHops', () => {
  it('trusts no proxy when unset, blank, zero or invalid', () => {
    expect(parseTrustProxyHops(undefined)).toBe(false);
    expect(parseTrustProxyHops('')).toBe(false);
    expect(parseTrustProxyHops('0')).toBe(false);
    expect(parseTrustProxyHops('-1')).toBe(false);
    expect(parseTrustProxyHops('abc')).toBe(false);
  });

  it('trusts the configured number of proxy hops', () => {
    expect(parseTrustProxyHops('3')).toBe(3);
  });
});
