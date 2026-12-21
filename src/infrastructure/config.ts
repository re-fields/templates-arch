import { URL } from 'node:url';
import { integer } from './validation';
export const APP_CONFIG = Symbol('APP_CONFIG');

export interface ApiConfig {
  url: URL;
  timeoutMs: number;
  retries: number;
  circuit?: CircuitConfig;
  credentials?: ClientCredentials;
}

export interface ClientCredentials {
  tokenUrl: URL;
  clientId: string;
  clientSecret: string;
  scope?: string;
  audience?: string;
}

export interface CircuitConfig {
  volumeThreshold: number;
  errorThresholdPercentage: number;
  windowMs: number;
  resetTimeoutMs: number;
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

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
function secureUrl(name: string, value: string) {
  const url = httpUrl(name, value);
  if (url.protocol !== 'https:' && !LOOPBACK.includes(url.hostname))
    throw new Error(name + ' exige HTTPS');
  return url;
}

export function readConfig(env: NodeJS.ProcessEnv) {
  function flag(key: string, fallback = false) {
    const value = env[key] ?? String(fallback);
    if (value !== 'true' && value !== 'false') throw new Error(key + ' deve ser true ou false');
    return value === 'true';
  }
  const environment = env.APP_ENV ?? 'production';
  if (!/^[a-z][a-z0-9-]{0,29}$/.test(environment)) throw new Error('APP_ENV inválido');
  const production = environment === 'production';
  const serviceName = env.SERVICE_NAME ?? 'template-bff';
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(serviceName)) throw new Error('SERVICE_NAME inválido');
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel))
    throw new Error('LOG_LEVEL inválido');
  const apis = new Map<string, ApiConfig>();
  function clientCredentials(prefix: string): ClientCredentials | undefined {
    const [tokenUrl, clientId, clientSecret] = ['_TOKEN_URL', '_CLIENT_ID', '_CLIENT_SECRET'].map(
      (suffix) => env[prefix + suffix],
    );
    if (!tokenUrl && !clientId && !clientSecret) return undefined;
    if (!tokenUrl || !clientId || !clientSecret)
      throw new Error(`Configure ${prefix}_TOKEN_URL, ${prefix}_CLIENT_ID e ${prefix}_CLIENT_SECRET`);
    return {
      tokenUrl: secureUrl(prefix + '_TOKEN_URL', tokenUrl),
      clientId,
      clientSecret,
      scope: env[prefix + '_TOKEN_SCOPE'] || undefined,
      audience: env[prefix + '_TOKEN_AUDIENCE'] || undefined,
    };
  }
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
    const option = (suffix: string, fallback: number, max: number, min = 1) =>
      integer(prefix + suffix, env[prefix + suffix] ?? String(fallback), max, min);
    apis.set(name, {
      url,
      timeoutMs: option('_TIMEOUT_MS', upstreamTimeoutMs, 2147483647),
      retries: option('_RETRIES', 0, 3, 0),
      circuit: flag(prefix + '_CIRCUIT_ENABLED')
        ? {
            volumeThreshold: option('_CIRCUIT_VOLUME_THRESHOLD', 5, 10000),
            errorThresholdPercentage: option('_CIRCUIT_ERROR_PERCENTAGE', 50, 100),
            windowMs: option('_CIRCUIT_WINDOW_MS', 10000, 3600000, 100),
            resetTimeoutMs: option('_CIRCUIT_RESET_TIMEOUT_MS', 10000, 3600000, 100),
          }
        : undefined,
      credentials: clientCredentials(prefix),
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
  const authDisabled = flag('AUTH_DISABLED');
  if (env.AUTH_ISSUER || env.AUTH_AUDIENCE || env.AUTH_JWKS_URI) {
    if (!env.AUTH_ISSUER || !env.AUTH_AUDIENCE || !env.AUTH_JWKS_URI)
      throw new Error('Configure AUTH_ISSUER, AUTH_AUDIENCE e AUTH_JWKS_URI');
    if (authDisabled) throw new Error('AUTH_DISABLED=true não pode ser usado com AUTH_ISSUER');
    secureUrl('AUTH_ISSUER', env.AUTH_ISSUER);
    const jwks = secureUrl('AUTH_JWKS_URI', env.AUTH_JWKS_URI);
    auth = { issuer: env.AUTH_ISSUER, audience: env.AUTH_AUDIENCE, jwks };
  } else if (!authDisabled) {
    throw new Error('Configure AUTH_ISSUER, AUTH_AUDIENCE e AUTH_JWKS_URI ou AUTH_DISABLED=true');
  } else if (production) {
    throw new Error('AUTH_DISABLED=true não é permitido com APP_ENV=production');
  }
  const swaggerEnabled = flag('SWAGGER_ENABLED', !production);
  if (swaggerEnabled && production)
    throw new Error('SWAGGER_ENABLED=true não é permitido com APP_ENV=production');
  const rateLimitKey = env.RATE_LIMIT_KEY ?? 'ip';
  if (rateLimitKey !== 'ip' && rateLimitKey !== 'api-key')
    throw new Error('RATE_LIMIT_KEY deve ser ip ou api-key');
  const rateLimitHeader = (env.RATE_LIMIT_API_KEY_HEADER ?? 'x-api-key').toLowerCase();
  if (!/^[a-z0-9-]{1,64}$/.test(rateLimitHeader)) throw new Error('RATE_LIMIT_API_KEY_HEADER inválido');
  return {
    environment,
    port: integer('PORT', env.PORT ?? '3000', 65535),
    serviceName,
    logLevel,
    apis,
    upstreamUrl: apis.get('default')?.url,
    swaggerEnabled,
    exampleEnabled: flag('EXAMPLE_ENABLED', true),
    corsOrigins,
    auth,
    redisUrl,
    rateLimit: integer('RATE_LIMIT_PER_MINUTE', env.RATE_LIMIT_PER_MINUTE ?? '0', 1000000, 0),
    rateLimitKey,
    rateLimitHeader,
    otlp: env.OTEL_EXPORTER_OTLP_ENDPOINT
      ? httpUrl('OTEL_EXPORTER_OTLP_ENDPOINT', env.OTEL_EXPORTER_OTLP_ENDPOINT)
      : undefined,
    runtimeMetrics: flag('OTEL_RUNTIME_METRICS_ENABLED'),
  };
}
