# Autenticação e autorização

O guard global em `src/infrastructure/auth.ts` exige Bearer JWT ao configurar `AUTH_ISSUER`, `AUTH_AUDIENCE` e `AUTH_JWKS_URI` do provedor OIDC. Use HTTPS. HTTP é aceito para testes em loopback. A verificação usa JOSE, chaves remotas com cache, RS256 ou ES256, emissor e audiência esperados, expiração e sujeito obrigatórios. O provedor deve emitir tokens de acesso destinados ao BFF.

- `@Public()` isenta uma rota ou controller da autenticação. As probes são públicas. O Swagger, quando habilitado, é servido por middleware público.
- `@RequireScopes('orders:read')` exige o escopo indicado em `scope`. A regra do método tem precedência sobre a do controller. Uma regra de escopo requer autenticação habilitada.
- O guard grava `principal` na requisição com `subject`, `scopes` e `tenant` opcional. Confira o tenant e a propriedade do recurso antes de acessar dados ou cache.
- Credencial ausente ou inválida gera 401. Escopo insuficiente gera 403. Falhas operacionais de consulta ao JWKS geram 503. A integração de saída resolve suas próprias credenciais conforme o contrato.

A suíte de integração cria um emissor JWKS local e tokens sintéticos para exercitar os claims.
