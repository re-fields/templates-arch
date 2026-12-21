import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { context, metrics, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import { RequestHandler } from 'express';
import { pino } from 'pino';
import { AppConfig } from './config';

const requests = new AsyncLocalStorage<{ id: string; signal: AbortSignal }>();
export const currentRequest = () => requests.getStore();

export class Observability {
  readonly log;
  onApplicationShutdown?: () => Promise<void>;
  private readonly tracer = trace.getTracer('bff');
  private readonly meter = metrics.getMeter('bff');
  private readonly duration = this.meter.createHistogram('bff.http.duration', { unit: 'ms' });

  constructor(config: AppConfig) {
    this.log = pino({
      name: config.serviceName,
      level: config.logLevel,
      base: { service: config.serviceName },
      mixin: () => ({
        requestId: currentRequest()?.id,
        traceId: trace.getActiveSpan()?.spanContext().traceId,
      }),
    });
  }

  readonly middleware: RequestHandler = (req, res, next) => {
    const received = req.get('x-request-id');
    const id = received && /^[a-zA-Z0-9._-]{1,80}$/.test(received) ? received : randomUUID();
    res.setHeader('x-request-id', id);
    const abort = new AbortController();
    const start = performance.now();
    const parent = propagation.extract(context.active(), { traceparent: req.get('traceparent') });
    requests.run({ id, signal: abort.signal }, () =>
      this.tracer.startActiveSpan(req.method, { kind: SpanKind.SERVER }, parent, (span) => {
        const done = () => {
          res.off('close', done);
          res.off('finish', done);
          if (!res.writableFinished) abort.abort();
          const route = String(req.route?.path ?? 'unmatched');
          const status = abort.signal.aborted ? 499 : res.statusCode;
          const fields = { route, status, method: req.method };
          const durationMs = performance.now() - start;
          span.updateName(req.method + ' ' + route).setAttributes(fields);
          if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
          this.duration.record(durationMs, { ...fields, direction: 'in' });
          this.log.info({ ...fields, requestId: id, durationMs }, 'http.request');
          span.end();
        };
        res.once('finish', done);
        res.once('close', done);
        next();
      }),
    );
  };

  async outgoing<T>(api: string, method: string, action: () => Promise<T>) {
    return this.tracer.startActiveSpan(method + ' ' + api, { kind: SpanKind.CLIENT }, async (span) => {
      const start = performance.now();
      let failed = false;
      try {
        return await action();
      } catch (error) {
        failed = true;
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        const fields = { api, method, failed };
        const durationMs = performance.now() - start;
        span.setAttributes(fields).end();
        this.duration.record(durationMs, { ...fields, direction: 'out' });
        this.log[failed ? 'warn' : 'info']({ ...fields, durationMs }, 'http.upstream');
      }
    });
  }
}
