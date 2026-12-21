# Arquétipo de BFF

Base NestJS 11 e TypeScript para adaptar uma ou mais APIs ao contrato do frontend. Use Node.js 22.13+ da linha 22 ou Node.js 24+ e npm.

## Criar um projeto independente

Na raiz do arquétipo, execute uma das opções abaixo. Cada comando cria uma pasta irmã, recusa um destino existente, prepara o nome do serviço, pacote, lockfile e `.env`, instala as dependências com `npm ci` e executa `npm run verify`.

```sh
npm run init:project -- meu-bff
npm run init:project -- outro-bff --without-example
```

A segunda opção omite o módulo de demonstração e seus testes. Se a instalação ou a verificação falhar, o diretório criado fica disponível para diagnóstico. Execute novamente a etapa que falhou dentro dele.

Para executar o próprio arquétipo, rode `npm ci` e copie `.env.example` para `.env`. No projeto escolhido, use `npm run start:dev`. Para execução compilada, rode `npm run build` e `npm run start:prod`.

## Rotas

| Rota | Comportamento |
| --- | --- |
| `GET /api/v1/health-check` | Liveness pública com `{"message":"OK"}`. |
| `GET /api/v1/ready` | Readiness pública da aplicação. Durante o encerramento responde 503. |
| `GET /api/v1/example?search=texto` | Quando o exemplo está instalado e habilitado, consulta `example` na origem padrão. Converte `{"name":"Exemplo"}` em `{"title":"Exemplo"}`. O filtro é opcional. |
| `/docs`, `/docs-json` | Swagger e OpenAPI públicos quando habilitados. |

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
| `UPSTREAM_URL`, `<NOME>_API_URL` | Origem padrão e origens nomeadas. `CUSTOMER_DATA_API_URL` usa o identificador `customer_data`. |
| `UPSTREAM_TIMEOUT_MS`, `<NOME>_API_TIMEOUT_MS` | Prazo total por chamada. Padrão de 3000 ms, herdado pelas origens nomeadas. |
| `UPSTREAM_RETRIES`, `<NOME>_API_RETRIES` | De 0 a 3 repetições adicionais de GET em falhas transitórias. Padrão 0. |
| `UPSTREAM_CIRCUIT_ENABLED`, `<NOME>_API_CIRCUIT_ENABLED` | Circuit breaker por origem, desativado por padrão. |
| `EXAMPLE_ENABLED`, `SWAGGER_ENABLED` | O exemplo depende de `UPSTREAM_URL` e começa habilitado quando instalado. Swagger começa desligado. |
| `CORS_ORIGINS`, `RATE_LIMIT_PER_MINUTE` | Origens exatas separadas por vírgula e limite local por IP e rota. O padrão desativa ambos. |
| `AUTH_ISSUER`, `AUTH_AUDIENCE`, `AUTH_JWKS_URI` | Configure os três para exigir JWT. Configuração parcial falha na inicialização. |
| `REDIS_URL` | Ativa a conexão para cache explícito no service. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | URL base do coletor OTLP/HTTP para métricas e traces. |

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

Use endereços alcançáveis pelo contêiner para as integrações. Consulte o [status do projeto](docs/STATUS.md), os [guias técnicos](docs/implementation/README.md), as [instruções para agentes](AGENTS.md) e a [ficha de implementação](docs/agents/task-template.md).
