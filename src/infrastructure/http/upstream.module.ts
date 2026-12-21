import { DynamicModule, Global, Module } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { Observability } from '../observability';
import { UpstreamClient } from './upstream.client';
import { ReadCache } from '../cache';

@Global()
@Module({
  providers: [UpstreamClient, ReadCache],
  exports: [UpstreamClient, ReadCache, APP_CONFIG, Observability],
})
export class UpstreamModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: UpstreamModule,
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: Observability, useValue: new Observability(config) },
      ],
    };
  }
}
