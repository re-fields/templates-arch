import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ExampleModule } from '../features/example/example.module';
import { AppConfig } from './config';
import { HealthController } from './health.controller';
import { UpstreamModule } from './http/upstream.module';
import { AuthGuard } from './auth';
import { rateLimitTracker } from './rate-limit';

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        UpstreamModule.register(config),
        ...(config.upstreamUrl && config.exampleEnabled ? [ExampleModule] : []),
        ...(config.rateLimit
          ? [
              ThrottlerModule.forRoot([
                { ttl: 60000, limit: config.rateLimit, getTracker: rateLimitTracker(config) },
              ]),
            ]
          : []),
      ],
      providers: [
        ...(config.rateLimit ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }] : []),
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    };
  }
}
