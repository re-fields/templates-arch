# Resiliência HTTP

O provider chama `UpstreamClient.request(method, path, options)` com um caminho relativo à URL configurada. A opção `api` seleciona uma origem lógica. Use `query` para parâmetros e `body` para JSON. Redirecionamentos são rejeitados.

O prazo total inclui tentativas, espera e leitura da resposta. A desconexão do consumidor cancela a chamada ativa. Por origem, configure de zero a três retries de GET para falhas de transporte ou HTTP 502, 503 e 504. O intervalo cresce exponencialmente com jitter.

Com circuito habilitado, uma instância de Opossum por origem e processo contabiliza o resultado final após retries. O circuito abre quando a taxa de falha atinge o percentual configurado com o volume mínimo de chamadas na janela. Após o prazo de recuperação, permite uma tentativa: sucesso fecha o circuito e falha o reabre. Enquanto aberto, a chamada é rejeitada com 503 sem chegar à origem.

| Variável | Padrão | Intervalo |
| --- | --- | --- |
| `<PREFIXO>_CIRCUIT_VOLUME_THRESHOLD` | 5 chamadas | 1 a 10000 |
| `<PREFIXO>_CIRCUIT_ERROR_PERCENTAGE` | 50% | 1 a 100 |
| `<PREFIXO>_CIRCUIT_WINDOW_MS` | 10000 ms, em dez intervalos | 100 a 3600000 |
| `<PREFIXO>_CIRCUIT_RESET_TIMEOUT_MS` | 10000 ms | 100 a 3600000 |

`<PREFIXO>` é `UPSTREAM` para a origem padrão ou `<NOME>_API` para origens nomeadas. As variáveis só são lidas quando `<PREFIXO>_CIRCUIT_ENABLED=true`.

Contam como falha: erro de transporte, HTTP 500 ou superior, JSON inválido e prazo excedido, inclusive quando o prazo vence durante a espera entre retries. Ficam fora da contagem, como sucesso na janela, erros HTTP de origem abaixo de 500 e o cancelamento causado pela desconexão do consumidor. Essas chamadas ignoradas também diluem a taxa de falha.

O contrato padrão usa 502 para falha ou JSON inválido, 504 para prazo excedido e 503 para circuito aberto. Para um mapeamento de negócio específico, defina o contrato de erro da feature e teste os casos relevantes.
