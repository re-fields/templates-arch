# Contratos HTTP e operação

- O controller usa DTOs de entrada com validadores do class-validator e documenta a resposta com Swagger. O ValidationPipe global transforma a entrada e rejeita campos extras. O service valida o JSON recebido da API.
- O filtro global preserva o status de exceções HTTP e acrescenta `statusCode`, o código simbólico em `code` e `requestId`. Exceções inesperadas geram 500 com mensagem genérica. 401 inclui `WWW-Authenticate: Bearer` e 429 inclui `Retry-After`. Use mensagens públicas nas exceções da feature.
- Helmet está ativo. Configure `CORS_ORIGINS` com origens exatas.
- O limite de requisições é responsabilidade do gateway e fica desligado no BFF (`RATE_LIMIT_PER_MINUTE=0`). O mecanismo local continua disponível: conta por instância e por rota, identifica o consumidor pelo IP ou, com `RATE_LIMIT_KEY=api-key`, pelo hash do header `RATE_LIMIT_API_KEY_HEADER` (padrão `x-api-key`). Requisições sem a chave são agrupadas por IP.
- `GET /api/v1/health-check` indica liveness. `GET /api/v1/ready` indica se o processo aceita tráfego e retorna 503 no encerramento. A readiness não consulta origens, Redis ou JWKS de propósito: uma origem fora do ar tiraria todas as réplicas de uso ao mesmo tempo. Falhas de origem são tratadas por rota com timeout, retry e circuit breaker.
- Os hooks de shutdown encerram o HTTP, os circuitos, a conexão Redis e a exportação de telemetria. Defina o prazo de encerramento do ambiente de acordo com o tempo máximo das chamadas.
