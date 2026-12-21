import { URL } from 'node:url';
import { integer } from './validation';
export const APP_CONFIG = Symbol('APP_CONFIG');

export interface ApiConfig {
  url: URL;
  timeoutMs: number;
  retries: number;
  circuit: boolean;
}

export type AppConfig = ReturnType<typeof readConfig>;

function httpUrl(name: string, value: string) {
  const url = URL.parse(value);
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${name} deve ser uma URL HTTP(S) sem credenciais, query ou fragmento`);
  }
  return url;
}

export function readConfig(env: NodeJS.ProcessEnv) {
  function flag(key: string, fallback = false) {
    const value = env[key] ?? String(fallback);
    if (value !== 'true' && value !== 'false') throw new Error(key + ' deve ser true ou false');
    return value === 'true';
  }
  const serviceName = env.SERVICE_NAME ?? 'template-bff';
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(serviceName)) throw new Error('SERVICE_NAME inválido');
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel))
    throw new Error('LOG_LEVEL inválido');
  const apis = new Map<string, ApiConfig>();
  const upstreamTimeoutMs = integer(
    'UPSTREAM_TIMEOUT_MS',
    env.UPSTREAM_TIMEOUT_MS ?? '3000',
    2147483647,
  );
  for (const key of Object.keys(env)) {
    if (key !== 'UPSTREAM_URL' && !/^[A-Z][A-Z0-9_]*_API_URL$/.test(key)) continue;
    const value = env[key];
    if (!value) continue;
    const prefix = key.slice(0, -4);
    const name = key === 'UPSTREAM_URL' ? 'default' : prefix.slice(0, -4).toLowerCase();
    if (prefix === 'DEFAULT_API') throw new Error('Use UPSTREAM_URL para a origem padrão');
    const url = httpUrl(key, value);
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    const timeoutKey = prefix + '_TIMEOUT_MS';
    const retryKey = prefix + '_RETRIES';
    apis.set(name, {
      url,
      timeoutMs: integer(timeoutKey, env[timeoutKey] ?? String(upstreamTimeoutMs), 2147483647),
      retries: integer(retryKey, env[retryKey] ?? '0', 3, 0),
      circuit: flag(prefix + '_CIRCUIT_ENABLED'),
    });
  }
  const corsOrigins = env.CORS_ORIGINS?.split(',').map((value) => {
    const origin = value.trim();
    if (httpUrl('CORS_ORIGINS', origin).origin !== origin)
      throw new Error('CORS_ORIGINS deve conter apenas origens');
    return origin;
  });
  const redisUrl = env.REDIS_URL;
  if (redisUrl && !['redis:', 'rediss:'].includes(URL.parse(redisUrl)?.protocol ?? ''))
    throw new Error('REDIS_URL inválida');
  let auth;
  if (env.AUTH_ISSUER || env.AUTH_AUDIENCE || env.AUTH_JWKS_URI) {
    if (!env.AUTH_ISSUER || !env.AUTH_AUDIENCE || !env.AUTH_JWKS_URI)
      throw new Error('Configure AUTH_ISSUER, AUTH_AUDIENCE e AUTH_JWKS_URI');
    const issuer = httpUrl('AUTH_ISSUER', env.AUTH_ISSUER);
    const jwks = httpUrl('AUTH_JWKS_URI', env.AUTH_JWKS_URI);
    for (const url of [issuer, jwks]) {
      if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
        throw new Error('Auth exige HTTPS');
    }
    auth = { issuer: env.AUTH_ISSUER, audience: env.AUTH_AUDIENCE, jwks };
  }
  return {
    port: integer('PORT', env.PORT ?? '3000', 65535),
    serviceName,
    logLevel,
    apis,
    upstreamUrl: apis.get('default')?.url,
    upstreamTimeoutMs,
    swaggerEnabled: flag('SWAGGER_ENABLED'),
    exampleEnabled: flag('EXAMPLE_ENABLED', true),
    corsOrigins,
    auth,
    redisUrl,
    rateLimit: integer('RATE_LIMIT_PER_MINUTE', env.RATE_LIMIT_PER_MINUTE ?? '0', 1000000, 0),
    otlp: env.OTEL_EXPORTER_OTLP_ENDPOINT
      ? httpUrl('OTEL_EXPORTER_OTLP_ENDPOINT', env.OTEL_EXPORTER_OTLP_ENDPOINT)
      : undefined,
  };
}
