# Contratos HTTP e operação

- O controller usa DTOs de entrada com validadores do class-validator e documenta a resposta com Swagger. O ValidationPipe global transforma a entrada e rejeita campos extras. O service valida o JSON recebido da API.
- O filtro global preserva o status de exceções HTTP e acrescenta o código HTTP simbólico e o ID de requisição. Exceções inesperadas geram mensagem genérica e 500. Use mensagens públicas nas exceções da feature.
- Helmet está ativo. Configure `CORS_ORIGINS` com origens exatas. O limite opcional de requisições usa o IP da conexão por rota e por processo. Em ambientes com proxy ou múltiplas réplicas, defina a política de identificação e o limite compartilhado na plataforma.
- `GET /api/v1/health-check` indica liveness. `GET /api/v1/ready` indica se o processo aceita tráfego e passa a retornar 503 no encerramento. Adicione verificações de dependências críticas conforme o projeto.
- Os hooks de shutdown encerram o HTTP, os circuitos, a conexão Redis e a exportação de telemetria. Defina o prazo de encerramento do ambiente de acordo com o tempo máximo das chamadas.
