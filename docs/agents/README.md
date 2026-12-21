# Fluxo de trabalho para agentes

A entrada comum é o [AGENTS.md](../../AGENTS.md). Use o gerador local para arquivos repetitivos e um agente de código, como Codex, para interpretar contratos, escrever a lógica e revisar o resultado. Os roteiros abaixo funcionam dentro da mesma sessão. Podem também servir de briefing para agentes separados quando a ferramenta e a tarefa permitirem.

| Papel | Contexto mínimo | Entrega |
| --- | --- | --- |
| Implementação de feature | Ficha preenchida, padrões locais, OpenAPI da origem e regra de autorização | Módulo, controller, service, provider, DTOs e testes do contrato |
| Implementação de infraestrutura | Guia pertinente, ponto de integração, opções de configuração, SLO e falhas esperadas | Componente compartilhado com testes de sucesso e degradação |
| Revisão | Tarefa, diff, contratos e resultado dos testes | Achados com arquivo, impacto, cenário e correção sugerida |

## Sequência

1. Leia o `AGENTS.md`, o módulo afetado e o guia referente à tarefa. Use a [ficha](task-template.md) para registrar decisões e lacunas relevantes.
2. Use o gerador se a tarefa criar uma feature. Para integração, confirme o contrato em uma especificação ou fixture sanitizada e preserve o comportamento dos consumidores atuais.
3. Na revisão, siga o fluxo completo da requisição. Verifique autorização do recurso, isolamento do cache, destino de credenciais, dados em logs, timeout e erros de origem conforme a mudança.
4. Execute os comandos exigidos pelo `AGENTS.md` e registre os resultados. Quando um padrão virar código, atualize a matriz e marque as configurações que passaram a existir.

O contexto permanente fica no repositório. Para IDEs ou assistentes que precisam de contexto explícito, envie primeiro o `AGENTS.md` e os caminhos dos guias pertinentes. Anexe apenas contratos autorizados, exemplos sintéticos e a parte relevante do código.
