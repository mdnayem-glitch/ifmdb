import { Request, Response, NextFunction } from 'express';
import config from '../config';

/**
 * Adds a standard `Server-Timing` header and logs requests slower than
 * `SLOW_REQUEST_MS` (default 500 ms). Never modifies response bodies.
 */
export const requestTiming = (req: Request, res: Response, next: NextFunction) => {
  const startNs = process.hrtime.bigint();

  // Inject Server-Timing right before headers are flushed
  const origWriteHead = res.writeHead.bind(res);
  (res as any).writeHead = function writeHeadWithTiming(
    statusCode: number,
    ...args: any[]
  ) {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    if (!res.headersSent) {
      const existing = res.getHeader('Server-Timing');
      const timing = `app;dur=${durationMs.toFixed(1)}`;
      res.setHeader(
        'Server-Timing',
        existing ? `${existing}, ${timing}` : timing,
      );
    }
    return (origWriteHead as any)(statusCode, ...args);
  };

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    if (durationMs >= config.slow_request_ms) {
      const cacheState = res.getHeader('X-Cache') || '-';
      // console.warn(
      //   `[SLOW ${durationMs.toFixed(0)}ms] ${req.method} ${req.originalUrl} -> ${res.statusCode} (cache=${cacheState})`,
      // );
    }
  });

  next();
};
