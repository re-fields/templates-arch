# Arquétipo de BFF

Base NestJS 11 e TypeScript para adaptar uma ou mais APIs ao contrato do frontend. Use Node.js 22.13+ da linha 22 ou Node.js 24+ e npm.

## Arquitetura

O BFF fica entre o frontend e as APIs internas. Ele recebe chamadas no contrato da tela, autentica o usuário, chama uma ou mais origens com credenciais próprias e devolve só os campos que o frontend precisa.

### Contexto

```mermaid
flowchart LR
  FE[Frontend] -->|HTTPS + JWT do usuário| GW[API Gateway<br/>rate limit]
  GW --> BFF
  subgraph BFF[BFF NestJS]
    direction TB
    IN[Entrada HTTP<br/>auth, validação, erros]
    FT[Features<br/>controller, service, provider]
    UC[UpstreamClient<br/>timeout, retry, circuito, token]
    IN --> FT --> UC
  end
  IDP[Provedor OIDC] -.->|JWKS| IN
  IDP -.->|client credentials| UC
  UC -->|Bearer do BFF| API1[API interna A]
  UC --> API2[API interna B]
  FT <-.->|cache opcional| REDIS[(Redis)]
  BFF -.->|OTLP traces e métricas| COL[OTel Collector]
  COL -.-> PROM[(Prometheus)]
```

| Decisão | Como está montado |
| --- | --- |
| Autenticação de entrada | JWT validado com JWKS. A aplicação não inicia sem JWT, salvo `AUTH_DISABLED=true` fora de produção |
| Credenciais de saída | Token client credentials por origem, renovado pelo BFF. O token do usuário nunca é repassado |
| Swagger | Ligado fora de produção. Proibido com `APP_ENV=production` |
| Rate limit | Responsabilidade do gateway. O limitador local fica desligado e preparado para contar por IP ou API key |
| Readiness | Só indica o estado do processo. Falhas de origem são tratadas por rota |
| Resiliência | Timeout total por chamada, retry de GET em falhas transitórias e circuit breaker por origem |
| Observabilidade | Logs Pino em JSON com `x-request-id`, traces e métricas OTLP. Prometheus via coletor |
| Cache | Redis opcional e explícito no service, com chave isolada por tenant e usuário |

### Módulos

```mermaid
flowchart TB
  MAIN[main.ts<br/>config, telemetria, listen] --> APP[AppModule.register]
  APP --> UP[UpstreamModule global]
  APP --> HC[HealthController<br/>health-check, ready]
  APP --> FEAT[Módulos de feature]
  APP --> GUARDS[Guards globais<br/>ThrottlerGuard opcional, AuthGuard]
  UP --> CFG[APP_CONFIG]
  UP --> OBS[Observability]
  UP --> CLIENT[UpstreamClient]
  UP --> CACHE[ReadCache]
  CLIENT --> TOKENS[ServiceTokens]
  FEAT -.->|injeta| CLIENT
  FEAT -.->|injeta| CACHE
```

`createApp` em `src/infrastructure/app.ts` monta o pipeline HTTP: middleware de observabilidade, Helmet, CORS opcional, prefixo `/api/v1`, filtro de erros, `ValidationPipe` e Swagger quando permitido. O `UpstreamModule` é global: toda feature recebe a mesma configuração validada, o mesmo cliente HTTP e o mesmo cache.

### Fluxo de uma requisição

```mermaid
sequenceDiagram
  autonumber
  participant C as Frontend
  participant M as Middleware
  participant G as Guards
  participant CT as Controller
  participant S as Service
  participant P as Provider
  participant U as UpstreamClient
  participant O as API de origem
  C->>M: GET /api/v1/feature
  M->>M: x-request-id, trace, Helmet, CORS
  M->>G: requisição
  G->>G: rate limit (se ligado), JWT e scopes
  G->>CT: principal na requisição
  CT->>CT: ValidationPipe valida o DTO
  CT->>S: parâmetros validados
  S->>P: busca dados (ou ReadCache)
  P->>U: request(método, caminho relativo, api, query)
  U->>U: circuito, token de serviço (se configurado), timeout
  U->>O: HTTP com x-request-id, traceparent e Bearer do BFF
  O-->>U: JSON
  U-->>P: unknown
  P-->>S: unknown
  S->>S: valida e adapta ao contrato da tela
  S-->>CT: DTO de resposta
  CT-->>C: 200 JSON
  Note over M,CT: Qualquer exceção passa pelo ErrorFilter:<br/>statusCode, code, message e requestId
```

Cada camada tem uma responsabilidade:

| Camada | Responsabilidade | Não faz |
| --- | --- | --- |
| Controller | Rota, DTO de entrada, scopes e documentação Swagger | Chamar a origem ou transformar dados |
| Service | Autorização do recurso, cache, validação da resposta e adaptação | Conhecer URLs ou HTTP |
| Provider | Escolher a origem, o método, o caminho e a query | Tratar erros ou credenciais |
| UpstreamClient | Credencial, timeout, retry, circuito, correlação e mapeamento de erros | Regras de negócio |

### Chamada à origem

```mermaid
flowchart TD
  A[request] --> B{Origem configurada e<br/>caminho relativo válido?}
  B -- não --> E502a[502]
  B -- sim --> C{Circuito aberto?}
  C -- sim --> E503[503 Circuito aberto]
  C -- não --> D{Origem com<br/>client credentials?}
  D -- sim --> T[Token em cache ou<br/>novo token]
  T -- falha --> E502t[502 Credencial de<br/>serviço indisponível]
  T --> F
  D -- não --> F[fetch com timeout total]
  F --> G{Resposta}
  G -- 2xx --> OK[JSON ou undefined em 204]
  G -- 401 com token --> R[Descarta token e<br/>repete uma vez] --> F
  G -- "GET com 502/503/504<br/>ou falha de rede" --> RT{Restam retries?}
  RT -- sim --> W[Espera exponencial<br/>com jitter] --> F
  RT -- não --> E502b[502]
  G -- outro erro --> E502b
  F -- prazo esgotado --> E504[504]
```

Timeout, erro 5xx, falha de rede e JSON inválido contam como falha no circuito. Erros 4xx e a desconexão do consumidor não contam.

### Estrutura de pastas

```text
src/
  main.ts                      bootstrap: config, telemetria e listen
  features/
    <feature>/                 criada por npm run generate:feature
      <feature>.module.ts
      <feature>.controller.ts  rota, DTOs e scopes
      <feature>.service.ts     validação e adaptação
      <feature>.provider.ts    chamadas à origem
      dto/                     entrada (class-validator) e saída (Swagger)
  infrastructure/
    app.ts                     pipeline HTTP
    app.module.ts              registro de módulos e guards
    config.ts                  leitura e validação de todas as variáveis
    auth.ts                    AuthGuard, @Public e @RequireScopes
    cache.ts                   ReadCache com Redis
    observability.ts           logs, request id, traces e métricas
    telemetry.ts               SDK OpenTelemetry e métricas do processo
    rate-limit.ts              identificação por IP ou API key
    health.controller.ts       liveness e readiness
    http/
      upstream.module.ts       módulo global compartilhado
      upstream.client.ts       cliente HTTP resiliente
      service-token.ts         tokens client credentials
      error.filter.ts          contrato de erro
test/
  unit/                        regras puras, base do Stryker
  integration/                 cliente, auth, cache, telemetria e geradores
  e2e/                         contrato HTTP com servidores locais
  helpers.cjs                  configuração padrão dos testes
scripts/                       geradores de projeto e feature
docs/                          guias técnicos e fluxo para agentes
```

## Criar um projeto independente

Na raiz do arquétipo, execute uma das opções abaixo. Cada comando cria uma pasta irmã, recusa um destino existente, prepara o nome do serviço, pacote, lockfile e `.env`, instala as dependências com `npm ci` e executa `npm run verify`.

```sh
npm run init:project -- meu-bff
npm run init:project -- outro-bff --without-example
```

A segunda opção omite o módulo de demonstração, seus testes, a variável `EXAMPLE_ENABLED` e as referências na documentação. O projeto criado não inclui o inicializador. O npm é chamado pelo mesmo `npm-cli.js` que executou o comando ou, fora do npm, por `cmd.exe` no Windows e `npm` nos demais sistemas. Se a preparação dos arquivos falhar, somente o diretório criado pela execução é removido. Se a instalação ou a verificação falhar, o diretório criado fica disponível para diagnóstico. Execute novamente a etapa que falhou dentro dele.

Para executar o próprio arquétipo, rode `npm ci` e copie `.env.example` para `.env`. No projeto escolhido, use `npm run start:dev`. Para execução compilada, rode `npm run build` e `npm run start:prod`.

## Rotas

| Rota | Comportamento |
| --- | --- |
| `GET /api/v1/health-check` | Liveness pública com `{"message":"OK"}`. |
| `GET /api/v1/ready` | Readiness pública da aplicação. Durante o encerramento responde 503. |
| `GET /api/v1/example?search=texto` | Quando o exemplo está instalado e habilitado, consulta `example` na origem padrão. Converte `{"name":"Exemplo"}` em `{"title":"Exemplo"}`. O filtro é opcional. |
| `/docs`, `/docs-json` | Swagger e OpenAPI. Ligados fora de produção e proibidos com `APP_ENV=production`. |

## Criar uma feature

```sh
npm run generate:feature -- resumo-pedidos
```

1. O gerador cria módulo, controller, service, provider e dois DTOs em `src/features/resumo-pedidos/`. Também cria um teste que inicializa o módulo e resolve as dependências pelo Nest.
2. Importe `ResumoPedidosModule` e inclua a classe na lista `imports` de `AppModule.register` em `src/infrastructure/app.module.ts`. O módulo HTTP global é registrado uma vez por aplicação.
3. Defina os campos dos DTOs, os validadores de entrada, as rotas e a autorização no controller. O service valida a resposta da origem e adapta o resultado. O provider escolhe a API, o método e o caminho relativo.
4. Cubra a regra de negócio com testes unitários e o contrato da rota com testes HTTP. Execute `npm run verify` e `npm run test:mutation`.

Com `ORDERS_API_URL=http://localhost:4001/internal/`, o provider pode consultar `/internal/orders?page=1` e criar um pedido pela mesma integração.

```ts
this.upstream.request('GET', 'orders', { api: 'orders', query: { page: '1' } });
this.upstream.request('POST', 'orders', { api: 'orders', body: { quantity: 2 } });
```

O cliente suporta GET, POST, PUT, PATCH e DELETE. `getJson('orders')` consulta a origem padrão. A resposta JSON é `unknown` até a validação pelo service. Um 204 resulta em `undefined`.

## Configuração

| Variável | Comportamento |
| --- | --- |
| `SERVICE_NAME`, `PORT`, `LOG_LEVEL` | Identidade do serviço no Swagger e no Pino, porta 3000 e nível info. |
| `APP_ENV` | Ambiente, como `local`, `staging` ou `production`. Padrão `production`. Em produção o Swagger e `AUTH_DISABLED` são recusados. |
| `UPSTREAM_URL`, `<NOME>_API_URL` | Origem padrão e origens nomeadas. `CUSTOMER_DATA_API_URL` usa o identificador `customer_data`. |
| `UPSTREAM_TIMEOUT_MS`, `<NOME>_API_TIMEOUT_MS` | Prazo total por chamada. Padrão de 3000 ms, herdado pelas origens nomeadas. |
| `UPSTREAM_RETRIES`, `<NOME>_API_RETRIES` | De 0 a 3 repetições adicionais de GET em falhas transitórias. Padrão 0. |
| `UPSTREAM_CIRCUIT_ENABLED`, `<NOME>_API_CIRCUIT_ENABLED` | Circuit breaker por origem, desativado por padrão. |
| `<PREFIXO>_CIRCUIT_VOLUME_THRESHOLD`, `<PREFIXO>_CIRCUIT_ERROR_PERCENTAGE`, `<PREFIXO>_CIRCUIT_WINDOW_MS`, `<PREFIXO>_CIRCUIT_RESET_TIMEOUT_MS` | Ajustes do circuito quando habilitado. `<PREFIXO>` é `UPSTREAM` ou `<NOME>_API`. Padrões: 5 chamadas (1 a 10000), 50% de falha (1 a 100), janela de 10000 ms e recuperação após 10000 ms (100 a 3600000). |
| `EXAMPLE_ENABLED`, `SWAGGER_ENABLED` | O exemplo depende de `UPSTREAM_URL` e começa habilitado quando instalado. Swagger segue `APP_ENV`: ligado fora de produção. |
| `CORS_ORIGINS` | Origens exatas separadas por vírgula. Desativado por padrão. |
| `RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_KEY`, `RATE_LIMIT_API_KEY_HEADER` | Limite local por instância e rota, desligado (`0`) porque o gateway aplica o limite. `RATE_LIMIT_KEY` é `ip` ou `api-key`; o header padrão é `x-api-key`. |
| `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_JWKS_URI`, `AUTH_DISABLED` | Configure os três para exigir JWT ou, fora de produção, `AUTH_DISABLED=true`. Sem uma das opções a aplicação não inicia. |
| `<PREFIXO>_TOKEN_URL`, `<PREFIXO>_CLIENT_ID`, `<PREFIXO>_CLIENT_SECRET`, `<PREFIXO>_TOKEN_SCOPE`, `<PREFIXO>_TOKEN_AUDIENCE` | Token OAuth2 client credentials enviado à origem. Ver o [guia de autenticação](docs/implementation/auth.md). |
| `REDIS_URL` | Ativa a conexão para cache explícito no service. |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_RUNTIME_METRICS_ENABLED` | URL base do coletor OTLP/HTTP para métricas e traces. A flag acrescenta métricas do processo Node.js. Prometheus é atendido pelo coletor. |

A aplicação inclui `x-request-id` na resposta e nas chamadas de origem. Os erros HTTP têm `statusCode`, `code`, `message` e `requestId`. Falhas da origem e respostas inválidas geram 502, timeout gera 504 e circuito aberto gera 503.

## Qualidade dos testes

| Comando | Verificação |
| --- | --- |
| `npm run verify` | ESLint, Prettier, typecheck, build, testes e cobertura. |
| `npm test` | Build e suíte completa. |
| `npm run test:unit`, `npm run test:integration`, `npm run test:e2e` | Suítes por camada. |
| `npm run test:coverage` | c8 com todos os arquivos TypeScript de `src/`. Mínimos de 90% de linhas, 75% de ramificações e 90% de funções. Relatórios em `coverage/`. |
| `npm run test:mutation` | Stryker aplica mutações nos services de features e em `validation.ts` usando a suíte unitária. Mínimo de 75%. Relatório em `reports/mutation/mutation.html`. |
| `npm run test:load` | Com k6 instalado e o BFF ativo, exercita o health check por cinco segundos. Use `BASE_URL` para outro endereço. |
| `npm run format` | Formata os arquivos de código. |

Em ambientes Linux mínimos, instale `procps` para que o Stryker consiga usar `ps` durante os testes de mutação.

O fluxo do GitHub Actions executa a verificação, a construção Docker e os testes de mutação em pushes e pull requests. Os testes usam servidores locais, chaves efêmeras e um substituto do Redis.

## Docker

```sh
docker build -t meu-bff .
docker run --rm -p 3000:3000 --env-file .env meu-bff
```

Use endereços alcançáveis pelo contêiner para as integrações. Consulte os [guias técnicos](docs/implementation/README.md), as [instruções para agentes](AGENTS.md) e a [ficha de implementação](docs/agents/task-template.md).
