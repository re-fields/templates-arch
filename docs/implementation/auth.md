# Autenticação e credenciais

## Entrada: JWT do consumidor

O guard global em `src/infrastructure/auth.ts` exige Bearer JWT quando `AUTH_ISSUER`, `AUTH_AUDIENCE` e `AUTH_JWKS_URI` estão configurados. Use HTTPS. HTTP é aceito só em loopback, para testes. A verificação usa JOSE, chaves remotas com cache, RS256 ou ES256, emissor e audiência esperados, expiração e sujeito obrigatórios.

- A aplicação não inicia sem autenticação. Fora de produção, `AUTH_DISABLED=true` libera explicitamente o desenvolvimento local. Com `APP_ENV=production`, `AUTH_DISABLED=true` impede a inicialização, assim como combinar `AUTH_DISABLED=true` com as variáveis `AUTH_*`.
- Com autenticação desligada, rotas sem scope ficam abertas e rotas com `@RequireScopes` respondem 403.
- `@Public()` isenta uma rota ou controller da autenticação. As probes são públicas.
- `@RequireScopes('orders:read')` exige o escopo indicado em `scope`. A regra do método tem precedência sobre a do controller.
- O guard grava `principal` na requisição com `subject`, `scopes` e `tenant` opcional. Confira o tenant e a propriedade do recurso antes de acessar dados ou cache.
- Credencial ausente ou inválida gera 401 com `WWW-Authenticate: Bearer`. Escopo insuficiente gera 403. Falha ao consultar o JWKS gera 503.

## Swagger

O Swagger é servido em `/docs` e `/docs-json` sem passar pelo guard. Ele começa ligado fora de produção e desligado com `APP_ENV=production`. `SWAGGER_ENABLED=true` em produção impede a inicialização. `APP_ENV` assume `production` quando ausente.

## Saída: credenciais para as APIs de origem

O BFF não repassa o token do consumidor. Cada origem que exige autenticação recebe um token próprio do BFF, obtido por OAuth2 client credentials:

| Variável | Uso |
| --- | --- |
| `<PREFIXO>_TOKEN_URL` | Endpoint de token. HTTPS, exceto loopback |
| `<PREFIXO>_CLIENT_ID`, `<PREFIXO>_CLIENT_SECRET` | Credenciais do BFF, enviadas por HTTP Basic |
| `<PREFIXO>_TOKEN_SCOPE`, `<PREFIXO>_TOKEN_AUDIENCE` | Opcionais, repassados ao provedor |

`<PREFIXO>` é `UPSTREAM` ou `<NOME>_API`. URL, ID e segredo são configurados juntos, ou a aplicação não inicia. Guarde o segredo no cofre de segredos do ambiente e injete como variável.

O cliente HTTP busca o token sob demanda, uma vez por origem mesmo com chamadas simultâneas, e o reutiliza até 30 segundos antes de expirar (ou 10% da validade, se for menor). Sem `expires_in`, considera 60 segundos. O prazo da chamada inclui a espera pelo token. Se a origem responder 401, o token é descartado e a chamada é repetida uma vez com um novo. Falha no endpoint de token gera 502 com `Credencial de serviço indisponível` e o log `service_token.failed` registra apenas a origem e o status. O provider não precisa tratar credenciais.

A suíte de integração usa emissor JWKS e endpoint de token locais com valores sintéticos.
