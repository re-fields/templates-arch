const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { Reflector } = require('@nestjs/core');
const { AuthGuard, Public, RequireScopes } = require('../../dist/infrastructure/auth');
const { readConfig } = require('../helpers.cjs');
const { createApp } = require('../../dist/infrastructure/app');

test('validates signed tokens, issuer, audience, expiration and scopes with local JWKS', async (t) => {
  const { SignJWT, exportJWK, generateKeyPair } = await import('jose');
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = await exportJWK(publicKey);
  const server = createServer((req, res) => res.end(JSON.stringify({ keys: [jwk] })));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const issuer = 'http://127.0.0.1:' + server.address().port;
  const config = readConfig({
    AUTH_ISSUER: issuer,
    AUTH_AUDIENCE: 'test',
    AUTH_JWKS_URI: issuer + '/keys',
    LOG_LEVEL: 'silent',
  });
  const guard = new AuthGuard(config, new Reflector());
  class Resource {}
  RequireScopes('read')(Resource);
  const req = { headers: {} };
  const context = {
    getHandler: () => Resource,
    getClass: () => Resource,
    switchToHttp: () => ({ getRequest: () => req }),
  };
  await assert.rejects(guard.canActivate(context), { name: 'UnauthorizedException' });
  const check = async (options = {}) => {
    const token = await new SignJWT({
      sub: 'subject',
      tenant: 'one',
      scope: 'read',
      iss: issuer,
      aud: 'test',
      exp: Math.floor(Date.now() / 1000) + 60,
      ...options,
    })
      .setProtectedHeader({ alg: 'ES256' })
      .sign(privateKey);
    req.headers.authorization = 'Bearer ' + token;
    return guard.canActivate(context);
  };
  assert.equal(await check(), true);
  assert.deepEqual(req.principal, { subject: 'subject', tenant: 'one', scopes: ['read'] });
  for (const claims of [{ exp: 1 }, { aud: 'wrong' }, { iss: 'wrong' }, { sub: '' }])
    await assert.rejects(check(claims), { name: 'UnauthorizedException' });
  await assert.rejects(check({ scope: 'write' }), { name: 'ForbiddenException' });

  class Controller {}
  RequireScopes('read', 'write')(Controller);
  const handler = () => {};
  Public()(handler);
  context.getHandler = () => handler;
  context.getClass = () => Controller;
  await assert.rejects(check({ scope: 'read' }), { name: 'ForbiddenException' });
  assert.equal(await check({ scope: 'read write' }), true);
  RequireScopes('read')(handler);
  assert.equal(await check({ scope: 'read' }), true);
  context.getHandler = () => Resource;
  context.getClass = () => Resource;
  await assert.rejects(new AuthGuard(readConfig({}), new Reflector()).canActivate(context), {
    name: 'ForbiddenException',
  });
});

test('public probes bypass auth and throttling', async (t) => {
  const app = await createApp(
    readConfig({
      AUTH_ISSUER: 'https://issuer.test',
      AUTH_AUDIENCE: 'bff',
      AUTH_JWKS_URI: 'https://issuer.test/keys',
      SWAGGER_ENABLED: 'true',
      RATE_LIMIT_PER_MINUTE: '1',
      LOG_LEVEL: 'silent',
    }),
  );
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  for (let i = 0; i < 2; i++) assert.equal((await fetch(url + '/api/v1/ready')).status, 200);
});
