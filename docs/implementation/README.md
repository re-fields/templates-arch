# Guia de implementação do BFF

O projeto organiza o código por feature. A infraestrutura em `src/infrastructure/` é compartilhada pela aplicação. Consulte o [README](../../README.md) para variáveis e comandos.

| Guia | Disponível |
| --- | --- |
| [HTTP e operação](http-operation.md) | DTOs, validação, erros, Helmet, CORS, limite de requisições e probes |
| [Logs e observabilidade](observability.md) | Pino, correlação, métricas, traces OTLP e métricas do processo |
| [Resiliência](resilience.md) | Múltiplas origens, prazo total, retry de leituras e circuit breaker |
| [Autenticação](auth.md) | JWT com JWKS, scopes, Swagger por ambiente e credenciais para as origens |
| [Cache](cache.md) | Redis opcional, chaves isoladas e invalidação |

Cada projeto define os contratos de origem, a política de autorização de recursos e a consistência das leituras.
