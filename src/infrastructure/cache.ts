import { createHash } from 'node:crypto';
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG, AppConfig } from './config';
import { Observability } from './observability';

interface CacheScope {
  operation: string;
  tenant: string;
  subject: string;
  params: string;
}

@Injectable()
export class ReadCache implements OnModuleDestroy {
  private readonly client?: Redis;
  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly monitoring: Observability,
  ) {
    if (config.redisUrl) {
      this.client = new Redis(config.redisUrl, {
        keyPrefix: config.serviceName + ':',
        connectTimeout: 500,
        commandTimeout: 300,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 0,
      });
      this.client.on('error', () => monitoring.log.warn('cache.unavailable'));
    }
  }

  private key({ operation, tenant, subject, params }: CacheScope) {
    if (!operation || !tenant || !subject) throw new Error('Escopo do cache incompleto');
    return createHash('sha256')
      .update(JSON.stringify([operation, tenant, subject, params]))
      .digest('hex');
  }

  async read<T>(
    scope: CacheScope,
    ttlSeconds: number,
    load: () => Promise<T>,
    valid: (value: unknown) => value is T,
  ): Promise<T> {
    if (!this.client) return load();
    if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 1) throw new Error('TTL inválido');
    const key = this.key(scope);
    try {
      const raw = await this.client.get(key);
      if (raw !== null) {
        const cached: unknown = JSON.parse(raw);
        if (valid(cached)) return cached;
      }
    } catch {
      this.monitoring.log.warn('cache.read_failed');
    }
    const value = await load();
    if (valid(value)) {
      try {
        await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      } catch {
        this.monitoring.log.warn('cache.write_failed');
      }
    }
    return value;
  }
  async invalidate(scope: CacheScope) {
    await this.client?.del(this.key(scope));
  }
  onModuleDestroy() {
    this.client?.disconnect();
  }
}
