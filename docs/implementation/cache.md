# Cache de leituras

Com `REDIS_URL`, o Nest gerencia uma conexão ioredis para `ReadCache`. Injete o provider no service. Sem configuração, a leitura chama diretamente a função de origem.

```ts
const scope = { operation: 'orders.v1', tenant, subject, params: JSON.stringify([page, filter]) };
return this.cache.read(scope, 30, () => this.provider.list(page, filter), isOrderList);
```

Autorize o recurso primeiro. Use parâmetros normalizados e inclua na chave todas as dimensões de visibilidade. O serviço usa o nome da aplicação como prefixo e calcula um hash do escopo. O TTL é em segundos. A função de validação decide se o valor em cache pode ser reaproveitado e se a resposta da origem pode ser armazenada.

Em falha de leitura ou gravação, o service pode retornar os dados da origem. Após uma escrita confirmada, use `await this.cache.invalidate(scope)` para cada leitura afetada. Trate falhas de invalidação conforme o requisito de consistência. Leituras que exigem consistência estrita precisam de uma estratégia própria para escritas concorrentes.
