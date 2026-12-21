# Logs e observabilidade

Pino grava JSON em stdout. `SERVICE_NAME` identifica a aplicação e `LOG_LEVEL` ajusta o nível. `Observability` usa AsyncLocalStorage para propagar um `x-request-id` com até 80 caracteres alfanuméricos, ponto, hífen ou sublinhado. Valores ausentes ou inválidos recebem UUID. O mesmo ID acompanha a resposta e as chamadas de origem.

O evento `http.request` contém método, rota parametrizada, status e duração. `http.upstream` contém a origem lógica, método, indicação de falha e duração. Evite incluir corpos, URLs completas, credenciais e headers arbitrários nos logs da feature.

Com `OTEL_EXPORTER_OTLP_ENDPOINT`, o bootstrap inicia OpenTelemetry e exporta traces para `/v1/traces` e o histograma `bff.http.duration` para `/v1/metrics`. O cliente injeta o contexto de trace nas chamadas HTTP.

O BFF exporta somente OTLP. Para Prometheus, configure o OpenTelemetry Collector com o exporter `prometheus` ou `prometheusremotewrite`; o BFF não expõe `/metrics`.

`OTEL_RUNTIME_METRICS_ENABLED=true` acrescenta métricas do processo Node.js (event loop, heap e GC do V8) pela instrumentação `@opentelemetry/instrumentation-runtime-node`. Fica desligado por padrão e depende do endpoint OTLP.
