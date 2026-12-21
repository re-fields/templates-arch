# Resiliência HTTP

O provider chama `UpstreamClient.request(method, path, options)` com um caminho relativo à URL configurada. A opção `api` seleciona uma origem lógica. Use `query` para parâmetros e `body` para JSON. Redirecionamentos são rejeitados.

O prazo total inclui tentativas, espera e leitura da resposta. A desconexão do consumidor cancela a chamada ativa. Por origem, configure de zero a três retries de GET para falhas de transporte ou HTTP 502, 503 e 504. O intervalo cresce exponencialmente com jitter.

Com circuito habilitado, uma instância de Opossum por origem e processo contabiliza o resultado final após retries. O circuito abre quando a taxa de falha ultrapassa 50% com pelo menos cinco chamadas na janela. Após dez segundos permite uma tentativa de recuperação. Erros HTTP de origem abaixo de 500 ficam fora da contagem de falhas.

O contrato padrão usa 502 para falha ou JSON inválido, 504 para prazo excedido e 503 para circuito aberto. Para um mapeamento de negócio específico, defina o contrato de erro da feature e teste os casos relevantes.
