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
import { ApiConfig, APP_CONFIG, AppConfig } from '../config';
import { currentRequest, Observability } from '../observability';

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
type Operation = () => Promise<unknown>;

@Injectable()
export class UpstreamClient implements OnModuleDestroy {
  private readonly circuits = new Map<string, CircuitBreaker<[Operation], unknown>>();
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
      const operation = () => this.execute(url, init, origin);
      try {
        return await (origin.circuit ? this.circuit(api).fire(operation) : operation());
      } catch (error) {
        if (timeout.aborted)
          throw new GatewayTimeoutException('Tempo limite do serviço de origem excedido');
        if (CircuitBreaker.isOurError(error as Error))
          throw new ServiceUnavailableException('Circuito aberto');
        if (error instanceof SyntaxError)
          throw new BadGatewayException('Resposta inválida do serviço de origem');
        throw new BadGatewayException('Serviço de origem indisponível');
      }
    });
  }

  private async execute(
    url: URL,
    init: RequestInit & { signal: AbortSignal },
    origin: ApiConfig,
  ): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(url, init);
        if (response.ok) return response.status === 204 ? undefined : await response.json();
        await response.body?.cancel();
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

  private circuit(api: string) {
    const existing = this.circuits.get(api);
    if (existing) return existing;
    const breaker = new CircuitBreaker<[Operation], unknown>((operation) => operation(), {
      timeout: false,
      volumeThreshold: 5,
      errorThresholdPercentage: 50,
      resetTimeout: 10000,
      errorFilter: (error) =>
        (error instanceof OriginFailure && error.status < 500) || error?.name === 'AbortError',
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
