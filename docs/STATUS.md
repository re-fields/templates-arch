# Status do projeto

Atualizado em 21/12/2026. Este documento descreve o estado do arquétipo para orientar a próxima etapa de implementação.

## Resumo

O arquétipo já contém uma base NestJS reutilizável, suporte a múltiplas APIs, segurança HTTP, observabilidade, cache opcional e ferramentas de qualidade. A implementação foi exercitada localmente com testes, Docker, Redis e k6.

O fluxo de inicialização de projetos ainda precisa ser corrigido e validado. A opção sem exemplo deixa testes E2E que importam a feature removida, e a execução do npm via `execFileSync` não funciona de forma portátil no Windows. A configuração do GitHub Actions ainda não foi observada em uma execução remota.

## Capacidades implementadas

| Área | Implementação atual | Limite conhecido |
| --- | --- | --- |
| Projeto e organização | NestJS 11, TypeScript, organização por feature e geradores de projeto e feature | O inicializador requer revisão do spawn do npm, dos destinos existentes e da remoção do exemplo |
| Feature | Controller, service, provider, DTOs e teste de resolução de dependências | DTOs e regras de domínio começam vazios e precisam do contrato da feature |
| APIs externas | Clientes para GET, POST, PUT, PATCH e DELETE, por nome lógico, com JSON e query | Uma configuração por origem. Credenciais específicas de saída não têm mecanismo padrão |
| Prazo e repetição | Timeout total, cancelamento da chamada e retries opcionais de GET | Retry atual cobre falha de rede e status 502/503/504. Políticas são fixas |
| Circuit breaker | Opossum compartilhado por origem e processo | Mínimo de cinco chamadas, 50% de falha e recuperação em dez segundos são constantes no código |
| HTTP | Prefixo versionado, ValidationPipe, filtro de erros, Helmet, CORS opcional e rate limit local | CORS é configuração de allowlist. Rate limit por IP e processo precisa de decisão de proxy e réplicas |
| Autenticação | JWT/JWKS opcional, validação de emissor, audiência, expiração, subject, scopes e HTTPS | A aplicação exige token em rotas sem `@Public` quando auth está configurado. Swagger permanece público |
| Cache | Redis opcional com leitura, TTL, validação, isolamento por usuário e tenant, invalidação e degradação | Não é aplicado automaticamente. Chaves sempre exigem usuário e tenant. Falha de invalidação propaga ao chamador |
| Observabilidade | Pino JSON, Request ID, traces e histograma OTLP opcional, métricas de entrada e saída | Labels usam a rota parametrizada configurada pelo Express. Não há métricas de processo ou exportador Prometheus |
| Operação | Health check, readiness de processo, shutdown hooks e Docker multi-stage | Readiness não consulta upstream, Redis ou JWKS |
| Qualidade | ESLint, Prettier, typecheck, c8, unit, integração, E2E, Stryker, k6 e workflow GitHub Actions | Stryker cobre services de features e validador. k6 verifica apenas liveness. Workflow remoto não foi confirmado |

## Trabalho recomendado

### 1. Corrigir o inicializador de projetos

- Usar uma forma de invocação npm portátil entre Windows e Linux. No Windows, executar `npm.cmd` através de `cmd.exe` ou resolver o caminho executável conforme a plataforma.
- Validar o nome do projeto contra nomes reservados do Windows, separadores, nomes de dispositivo e normalização de caminho.
- Recusar diretório de destino existente e garantir que a limpeza em caso de falha só remova o diretório criado pela execução atual.
- Com `--without-example`, remover o módulo, imports, configuração, testes E2E e referências correspondentes de forma coerente.
- Criar teste de integração do inicializador que execute o caso com exemplo, sem exemplo, destino existente e falha durante instalação/verificação.
- Executar `init:project` em Windows e Linux. Confirmar que o projeto copiado passa `verify`, e que a feature sem exemplo executa a suíte integral.

### 2. Configurar o circuit breaker

- Expor por origem `volumeThreshold`, `errorThresholdPercentage`, janela e `resetTimeout`, com validação de intervalo.
- Diferenciar timeout causado pelo cliente de cancelamento causado pela desconexão do consumidor. A desconexão não deve ser contabilizada como falha da origem.
- Testar estado fechado, abertura após a janela, rejeição sem chamar upstream e recuperação half-open.
- Documentar os padrões e as variáveis no README, `.env.example` e guia de resiliência.

### 3. Fortalecer decisões de operação e segurança

- Definir como proteger o Swagger em ambientes que habilitam autenticação, sem depender do guard de controllers.
- Definir comportamento das rotas quando AUTH está desligado. Hoje o guard permite rotas sem requisito de scope.
- Definir contrato para respostas de erro e headers semânticos, e cobrir o filtro para 400, 401, 403, 429, 500 e exceção após headers enviados.
- Rever readiness conforme a plataforma de deploy. Adicionar verificações de dependências críticas apenas com timeout e política explícitos.
- Definir como credenciais de serviço e delegação chegam às APIs de origem, sem encaminhar bearer token automaticamente.
- Documentar o limite do rate limit local e a configuração de IP confiável quando houver proxy.
- Adicionar métricas de saturação de processo e definir exportação de métricas quando o ambiente precisar de Prometheus.

### 4. Completar qualidade e integração contínua

- Adicionar testes para erro do filtro, falha de bind/boot, desconexão do consumidor, scopes herdados do controller, invalidation Redis indisponível e limites do circuit breaker.
- Executar mutation testing em uma amostra representativa de providers e validar que o escopo e o timeout do Stryker permanecem viáveis quando features reais forem adicionadas.
- Confirmar a execução do workflow em GitHub e revisar os alertas de dependências de desenvolvimento.
- Expandir o teste k6 para uma feature representativa e definir thresholds de latência compatíveis com o ambiente.
- Validar a construção de imagem com as etapas de verificação usadas no CI. A imagem de runtime deve conter só dependências de produção.

## Critérios para considerar o arquétipo pronto

- O inicializador funciona nos sistemas operacionais suportados e o projeto gerado, com e sem exemplo, passa todas as verificações.
- Cada configuração documentada é lida, validada e exercitada por teste, ou fica explicitamente marcada como configuração futura.
- Swagger e probes têm política de acesso definida quando auth é ligada.
- Circuit breaker, retries, cache e cancelamento têm testes dos estados de falha e recuperação.
- A suíte detecta alterações erradas no filtro HTTP, providers e inicializador.
- O workflow de CI passa em um projeto criado pelo inicializador.
- O README e o `AGENTS.md` descrevem o comportamento observado e os comandos que passaram.

## Verificações já realizadas

Na revisão anterior passaram o `verify` do arquétipo, a suíte após gerar e registrar uma feature, a suíte de um projeto criado sem exemplo, o Stryker com 39 de 39 mutações detectadas, o build Docker e uma execução k6 com 40 de 40 checks aprovados. Redis foi validado localmente para hit, expiração e invalidação. A opção `init:project` completa ainda não foi validada ponta a ponta.
