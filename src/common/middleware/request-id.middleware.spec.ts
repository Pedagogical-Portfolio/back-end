import type { Request, Response } from 'express';
import { requestIdMiddleware } from './request-id.middleware';

function createReqRes(headers: Record<string, string> = {}) {
  const req = { headers } as unknown as Request;
  const setHeader = jest.fn();
  const res = { setHeader } as unknown as Response;
  return { req, res, setHeader };
}

describe('requestIdMiddleware', () => {
  it('generates a new requestId when none is provided', () => {
    const { req, res, setHeader } = createReqRes();
    const next = jest.fn();

    requestIdMiddleware(req, res, next);

    expect(req.requestId).toBeDefined();
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', req.requestId);
    expect(next).toHaveBeenCalled();
  });

  it('reuses an incoming x-request-id header', () => {
    const { req, res } = createReqRes({ 'x-request-id': 'existing-id' });
    const next = jest.fn();

    requestIdMiddleware(req, res, next);

    expect(req.requestId).toBe('existing-id');
    expect(next).toHaveBeenCalled();
  });
});
