import { setTimeout as delay } from 'node:timers/promises';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { propagation, context } from '@opentelemetry/api';
import CircuitBreaker from 'opossum';
import { ApiConfig, APP_CONFIG, AppConfig, CircuitConfig } from '../config';
import { currentRequest, Observability } from '../observability';
import { ServiceTokens, TokenFailure } from './service-token';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
interface RequestOptions {
  api?: string;
  query?: Record<string, string>;
  body?: unknown;
}
class OriginFailure extends Error {
  constructor(readonly status: number) {
    super('Falha HTTP');
  }
}
class ConsumerAbort extends Error {
  constructor(cause: unknown) {
    super('Consumidor desconectado', { cause });
  }
}
type Operation = () => Promise<unknown>;

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

@Injectable()
export class UpstreamClient implements OnModuleDestroy {
  private readonly circuits = new Map<string, CircuitBreaker<[Operation], unknown>>();
  private readonly tokens = new ServiceTokens();
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly monitoring: Observability = new Observability(config),
  ) {}

  getJson(path: string, api = 'default') {
    return this.request('GET', path, { api });
  }

  async request(
    method: Method,
    path: string,
    { api = 'default', query, body }: RequestOptions = {},
  ): Promise<unknown> {
    const origin = this.config.apis.get(api);
    if (!origin) throw new BadGatewayException('Serviço de origem não configurado');
    const url = URL.parse(path, origin.url);
    if (
      !url ||
      !url.href.startsWith(origin.url.href) ||
      url.hash ||
      path.startsWith('/') ||
      /^[a-z]+:/i.test(path)
    ) {
      throw new BadGatewayException('Caminho de origem inválido');
    }
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
    const timeout = AbortSignal.timeout(origin.timeoutMs);
    const request = currentRequest();
    const signal = request ? AbortSignal.any([timeout, request.signal]) : timeout;
    const headers: Record<string, string> = { accept: 'application/json' };
    if (request) headers['x-request-id'] = request.id;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const init = { method, headers, signal, body: JSON.stringify(body), redirect: 'error' as const };
    return this.monitoring.outgoing(api, method, async () => {
      propagation.inject(context.active(), headers);
      const operation = () =>
        this.execute(api, url, init, origin).catch((error: unknown) => {
          throw request?.signal.aborted && !timeout.aborted ? new ConsumerAbort(error) : error;
        });
      try {
        return await (origin.circuit ? this.circuit(api, origin.circuit).fire(operation) : operation());
      } catch (error) {
        if (timeout.aborted)
          throw new GatewayTimeoutException('Tempo limite do serviço de origem excedido');
        if (CircuitBreaker.isOurError(error as Error))
          throw new ServiceUnavailableException('Circuito aberto');
        if (error instanceof TokenFailure) {
          this.monitoring.log.warn({ api, status: error.status }, 'service_token.failed');
          throw new BadGatewayException('Credencial de serviço indisponível');
        }
        if (error instanceof SyntaxError)
          throw new BadGatewayException('Resposta inválida do serviço de origem');
        throw new BadGatewayException('Serviço de origem indisponível');
      }
    });
  }

  private async execute(
    api: string,
    url: URL,
    init: RequestInit & { signal: AbortSignal; headers: Record<string, string> },
    origin: ApiConfig,
  ): Promise<unknown> {
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      try {
        let token: string | undefined;
        if (origin.credentials) {
          token = await abortable(
            this.tokens.get(api, origin.credentials, origin.timeoutMs),
            init.signal,
          );
          init.headers.authorization = 'Bearer ' + token;
        }
        const response = await fetch(url, init);
        if (response.ok) return response.status === 204 ? undefined : await response.json();
        await response.body?.cancel();
        if (response.status === 401 && token && !renewed) {
          this.tokens.invalidate(api, token);
          renewed = true;
          attempt--;
          continue;
        }
        throw new OriginFailure(response.status);
      } catch (error) {
        const transient =
          error instanceof TypeError ||
          (error instanceof OriginFailure && [502, 503, 504].includes(error.status));
        if (init.method !== 'GET' || !transient || attempt >= origin.retries || init.signal.aborted)
          throw error;
        await delay(50 * 2 ** attempt + Math.random() * 25, undefined, { signal: init.signal });
      }
    }
  }

  private circuit(api: string, options: CircuitConfig) {
    const existing = this.circuits.get(api);
    if (existing) return existing;
    const breaker = new CircuitBreaker<[Operation], unknown>((operation) => operation(), {
      timeout: false,
      volumeThreshold: options.volumeThreshold,
      errorThresholdPercentage: options.errorThresholdPercentage,
      rollingCountTimeout: options.windowMs,
      rollingCountBuckets: 10,
      resetTimeout: options.resetTimeoutMs,
      errorFilter: (error) =>
        (error instanceof OriginFailure && error.status < 500) || error instanceof ConsumerAbort,
    });
    breaker.on('open', () => this.monitoring.log.warn({ api }, 'circuit.open'));
    breaker.on('close', () => this.monitoring.log.info({ api }, 'circuit.close'));
    this.circuits.set(api, breaker);
    return breaker;
  }

  onModuleDestroy() {
    for (const breaker of this.circuits.values()) breaker.shutdown();
    this.circuits.clear();
  }
}
