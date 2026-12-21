# Instruções para agentes

Este repositório é um arquétipo de BFF em Node.js 22, TypeScript e NestJS 11. O BFF adapta APIs internas ao contrato do frontend. Consulte o [README](README.md) para configuração e execução.

## Criar ou alterar uma feature

1. Identifique o consumidor, o método e o caminho da rota, os parâmetros, a autorização, os status e payloads de sucesso e erro e o contrato da API de origem. Registre decisões e cenários de aceite na [ficha de implementação](docs/agents/task-template.md) quando a tarefa precisar ser detalhada.
2. Para uma feature nova, execute `npm run generate:feature -- nome-da-feature`. O gerador cria módulo, controller, service, provider com `UpstreamClient` injetado e DTOs em `src/features/<feature>/`. Ele também gera um teste de integração da injeção de dependências.
3. Implemente o contrato HTTP no controller e a transformação da resposta no service. Mantenha os DTOs e a autorização específica do recurso na feature. Siga o fluxo controller → service → provider → cliente HTTP. Mantenha caminhos e chamadas da API no provider.
4. Adicione `NomeDaFeatureModule` aos imports de `AppModule.register` em `src/infrastructure/app.module.ts`. O módulo de infraestrutura fornece uma instância compartilhada do cliente HTTP. Configure `UPSTREAM_URL` ou uma origem nomeada como `ORDERS_API_URL`. Guarde componentes compartilhados em `src/infrastructure/`, centralize opções validadas em `config.ts` e documente as novas variáveis em `.env.example` e no README.
5. Valide a mudança e registre os resultados conforme as seções abaixo. Consulte o [fluxo de trabalho para agentes](docs/agents/README.md) para implementação de infraestrutura e revisão.

Preserve os contratos existentes de rota, status e payload, salvo quando a tarefa pedir alterações. Em tarefas documentais, edite somente a documentação. Use exemplos e fixtures sintéticos. Exclua credenciais, tokens, dados pessoais e configurações reais de produção.

## Padrões do template

- As rotas usam o prefixo `/api/v1`. A base inclui health check e Swagger opcional.
- O cliente HTTP compartilhado aplica timeout. No exemplo, falhas da origem e respostas inválidas retornam `502`, e timeout retorna `504`.
- O provider usa `upstream.request(método, caminho, opções)` e caminhos relativos. Defina a opção `api` para origens nomeadas e use `query` para parâmetros. Documente o erro 503 quando a integração tiver circuito.
- Use os DTOs com class-validator para entrada e Swagger para saída. A validação global rejeita campos desconhecidos. O filtro HTTP acrescenta código e ID da requisição.
- Use `Observability.log` para eventos adicionais. O middleware Pino e o cliente HTTP já correlacionam a entrada e a origem. Mantenha tokens, corpos e dados pessoais fora dos logs.
- Confira a política de autenticação do projeto antes de publicar uma rota. O guard JWT requer emissor, audiência e JWKS. `AUTH_DISABLED=true` serve só fora de produção. Use `@RequireScopes` para permissões e valide tenant e propriedade do recurso na feature antes de ler o cache. Consulte os [guias técnicos](docs/implementation/README.md).
- Nunca repasse o token do consumidor para a origem. Quando a origem exigir autenticação, configure as variáveis `<PREFIXO>_TOKEN_URL`, `<PREFIXO>_CLIENT_ID` e `<PREFIXO>_CLIENT_SECRET`; o cliente HTTP obtém e renova o token. Use credenciais sintéticas nos testes.
- O Swagger é proibido com `APP_ENV=production`. O limite de requisições fica no gateway; mantenha `RATE_LIMIT_PER_MINUTE=0` salvo decisão contrária.
- Para cache e resiliência, confirme escopo de isolamento, idempotência e latência esperada. Atualize o guia afetado quando um padrão entrar no código.

## Escrever e revisar testes

- Associe cada cenário de aceite a um teste da rota ou interface pública. Em testes HTTP, verifique o status e o payload, incluindo a ausência de campos internos quando fizer parte do contrato.
- Cubra o caminho de sucesso e as falhas relevantes. Em `test/unit`, substitua o provider para verificar a adaptação de valores distintos. Em `test/integration`, teste o cliente e as integrações. Em `test/e2e`, exercite o contrato HTTP em portas efêmeras com uma origem local. Simule respostas inválidas, indisponibilidade e timeout quando aplicável.
- Em correções, confirme que o teste falha com o comportamento anterior. Ao criar ou alterar um service, execute `npm run test:mutation` e analise os mutantes sobreviventes. Exercite também os comportamentos HTTP que ficam fora do escopo do Stryker.
- Na revisão, percorra o fluxo da requisição e confira autorização, isolamento do cache, destino das credenciais, dados em logs, timeout e erros da origem conforme a mudança.

## Verificar e entregar

- Para alterações de código, execute `npm run verify`. Esse comando roda ESLint, Prettier e typecheck, compila e executa a suíte com mínimos de 90% de linhas, 75% de ramificações e 90% de funções. Use `npm test` para rodar a suíte sem o relatório de cobertura.
- O c8 mede todo `src/**/*.ts`, inclusive arquivos sem execução. O Stryker exige 75% de mutações detectadas nos services e no validador numérico. Use o relatório junto com a revisão dos cenários e das asserções.
- Para alterações no Dockerfile, verifique também a construção da imagem.
- Na entrega, registre as decisões assumidas, os testes executados, os resultados e as pendências verificáveis.
