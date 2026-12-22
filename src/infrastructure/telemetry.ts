import { AppConfig } from './config';

export async function startTelemetry(config: AppConfig) {
  if (!config.otlp) return;
  const { NodeSDK } = await import('@opentelemetry/sdk-node');
  const { OTLPTraceExporter } = await import('@opentelemetry/exporter-trace-otlp-http');
  const { OTLPMetricExporter } = await import('@opentelemetry/exporter-metrics-otlp-http');
  const { PeriodicExportingMetricReader } = await import('@opentelemetry/sdk-metrics');
  const base = config.otlp.href.replace(/\/$/, '');
  const instrumentations = [];
  if (config.runtimeMetrics) {
    const { RuntimeNodeInstrumentation } = await import('@opentelemetry/instrumentation-runtime-node');
    instrumentations.push(new RuntimeNodeInstrumentation());
  }
  const sdk = new NodeSDK({
    serviceName: config.serviceName,
    autoDetectResources: false,
    logRecordProcessors: [],
    instrumentations,
    traceExporter: new OTLPTraceExporter({ url: base + '/v1/traces', timeoutMillis: 3000 }),
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({ url: base + '/v1/metrics', timeoutMillis: 3000 }),
      }),
    ],
  });
  sdk.start();
  return sdk;
}
