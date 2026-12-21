import 'reflect-metadata';
import { pino } from 'pino';
import { readConfig } from './infrastructure/config';
import { startTelemetry } from './infrastructure/telemetry';
import { Observability } from './infrastructure/observability';

export async function bootstrap(config = readConfig(process.env), host = '0.0.0.0') {
  const sdk = await startTelemetry(config);
  const { createApp } = await import('./infrastructure/app.js');
  const app = await createApp(config);
  if (sdk) app.get(Observability).onApplicationShutdown = () => sdk.shutdown();
  app.enableShutdownHooks();
  try {
    await app.listen(config.port, host);
    app.get(Observability).log.info({ port: config.port }, 'app.started');
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}

if (require.main === module)
  bootstrap().catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    pino().fatal({ reason }, 'Falha ao iniciar o BFF. Confira a configuração e a porta.');
    process.exitCode = 1;
  });
