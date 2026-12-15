import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Express 4 ignores the promise an async handler returns, so a thrown error
 * never reaches the central error handler: the request hangs and Node treats
 * the rejection as unhandled, which stops the process by default. Wrapping a
 * handler sends that error to next() instead, so the caller gets a response.
 */
export function handleAsync(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
