const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} = require('@nestjs/common');
const { ThrottlerException } = require('@nestjs/throttler');
const { ErrorFilter } = require('../../dist/infrastructure/http/error.filter');

function response({ headersSent = false } = {}) {
  const res = {
    headersSent,
    headers: { 'x-request-id': 'req-1' },
    ended: false,
    setHeader: (name, value) => (res.headers[name.toLowerCase()] = value),
    getHeader: (name) => res.headers[name.toLowerCase()],
    status: (code) => ((res.statusCode = code), res),
    json: (body) => (res.body = body),
    end: () => (res.ended = true),
  };
  return res;
}

function run(error, options) {
  const errors = [];
  const filter = new ErrorFilter({ log: { error: (...args) => errors.push(args) } });
  const res = response(options);
  filter.catch(error, { switchToHttp: () => ({ getResponse: () => res }) });
  return { res, errors };
}

test('maps HTTP exceptions to the error contract', () => {
  const cases = [
    [
      new BadRequestException(['search must be shorter']),
      400,
      'BAD_REQUEST',
      ['search must be shorter'],
    ],
    [new UnauthorizedException(), 401, 'UNAUTHORIZED', 'Unauthorized'],
    [new ForbiddenException(), 403, 'FORBIDDEN', 'Forbidden'],
    [new ThrottlerException(), 429, 'TOO_MANY_REQUESTS', 'ThrottlerException: Too Many Requests'],
    [new HttpException('Personalizado', 418), 418, 'I_AM_A_TEAPOT', 'Personalizado'],
    [new HttpException('Fora da tabela', 599), 599, 'HTTP_ERROR', 'Fora da tabela'],
  ];
  for (const [error, status, code, message] of cases) {
    const { res, errors } = run(error);
    assert.equal(res.statusCode, status);
    assert.equal(res.body.statusCode, status);
    assert.equal(res.body.code, code);
    assert.deepEqual(res.body.message, message);
    assert.equal(res.body.requestId, 'req-1');
    assert.equal(res.headers['www-authenticate'], status === 401 ? 'Bearer' : undefined);
    assert.equal(errors.length, 0);
  }
});

test('hides unexpected errors behind a 500 and logs them', () => {
  const { res, errors } = run(new Error('segredo interno'));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, {
    message: 'Erro interno',
    statusCode: 500,
    code: 'INTERNAL_SERVER_ERROR',
    requestId: 'req-1',
  });
  assert.deepEqual(errors, [['request.failed']]);
});

test('only ends the response when headers were already sent', () => {
  const { res } = run(new Error('tarde'), { headersSent: true });
  assert.equal(res.ended, true);
  assert.equal(res.statusCode, undefined);
  assert.equal(res.body, undefined);
});
