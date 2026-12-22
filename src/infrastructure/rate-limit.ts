import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { AppConfig } from './config';

export function rateLimitTracker(config: Pick<AppConfig, 'rateLimitKey' | 'rateLimitHeader'>) {
  return (req: Record<string, unknown>) => {
    const request = req as unknown as Request;
    const ip = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    if (config.rateLimitKey !== 'api-key') return ip;
    const key = request.headers[config.rateLimitHeader];
    if (typeof key !== 'string' || !key) return 'anonymous:' + ip;
    return 'key:' + createHash('sha256').update(key).digest('hex');
  };
}
