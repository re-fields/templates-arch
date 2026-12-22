import { ClientCredentials } from '../config';

export class TokenFailure extends Error {
  constructor(readonly status?: number) {
    super('Falha ao obter credencial de serviço');
  }
}

interface CachedToken {
  value: string;
  expiresAt: number;
}

const REFRESH_MARGIN_MS = 30000;
const DEFAULT_EXPIRES_IN_S = 60;

export class ServiceTokens {
  private readonly cache = new Map<string, CachedToken>();
  private readonly pending = new Map<string, Promise<string>>();

  constructor(private readonly now = () => Date.now()) {}

  async get(api: string, credentials: ClientCredentials, timeoutMs: number): Promise<string> {
    const cached = this.cache.get(api);
    if (cached && cached.expiresAt > this.now()) return cached.value;
    let request = this.pending.get(api);
    if (!request) {
      request = this.fetch(api, credentials, timeoutMs).finally(() => this.pending.delete(api));
      this.pending.set(api, request);
    }
    return request;
  }

  invalidate(api: string, token: string) {
    if (this.cache.get(api)?.value === token) this.cache.delete(api);
  }

  private async fetch(api: string, credentials: ClientCredentials, timeoutMs: number) {
    const body = new URLSearchParams({ grant_type: 'client_credentials' });
    if (credentials.scope) body.set('scope', credentials.scope);
    if (credentials.audience) body.set('audience', credentials.audience);
    const basic = Buffer.from(
      encodeURIComponent(credentials.clientId) + ':' + encodeURIComponent(credentials.clientSecret),
    ).toString('base64');
    let response: Response;
    try {
      response = await fetch(credentials.tokenUrl, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          authorization: 'Basic ' + basic,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new TokenFailure();
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new TokenFailure(response.status);
    }
    const payload: unknown = await response.json().catch(() => undefined);
    const {
      access_token: token,
      token_type: type,
      expires_in: expiresIn,
    } = (payload ?? {}) as Record<string, unknown>;
    if (
      typeof token !== 'string' ||
      !token ||
      (type !== undefined && String(type).toLowerCase() !== 'bearer') ||
      (expiresIn !== undefined && (typeof expiresIn !== 'number' || expiresIn <= 0))
    ) {
      throw new TokenFailure(response.status);
    }
    const lifetimeMs = ((expiresIn as number | undefined) ?? DEFAULT_EXPIRES_IN_S) * 1000;
    const margin = Math.min(REFRESH_MARGIN_MS, lifetimeMs / 10);
    this.cache.set(api, { value: token, expiresAt: this.now() + lifetimeMs - margin });
    return token;
  }
}
