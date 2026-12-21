# Ficha de implementação

Preencha os campos relevantes antes de pedir a implementação. Use exemplos sintéticos e indique quais decisões ainda estão abertas.

- **Objetivo e consumidor** — tela, fluxo e comportamento que a mudança deve viabilizar.
- **Contrato HTTP** — método, rota, parâmetros, exemplos de entrada e saída, status e erros.
- **Acesso** — rota pública ou protegida, scopes, tenant, propriedade do recurso e credenciais para a origem.
- **Origem** — nome do serviço, operação, contrato, exemplo de resposta e mapeamento para o frontend.
- **Cache** — se permitido, escopo da chave, TTL, invalidação e comportamento sem Redis.
- **Resiliência** — prazo total, idempotência, erros elegíveis para retry e resposta quando a origem estiver indisponível.
- **Telemetria** — nome estável da operação, sinais necessários e campos proibidos.
- **Testes** — valores distintos para a mesma regra, asserções de contrato e mutações que precisam ser detectadas.
- **Aceite** — cenários observáveis de sucesso e falha, comandos a executar e arquivos de referência.

## Pedido reutilizável para a IA

> Leia o AGENTS.md e o guia de implementação aplicável. Use o contrato e os exemplos desta ficha para implementar a mudança na feature indicada. Preserve os contratos existentes, exercite os cenários de aceite e informe os arquivos alterados, os testes executados e as decisões que precisarem de validação.
