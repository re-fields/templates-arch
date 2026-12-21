const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ExampleService } = require('../../dist/features/example/example.service');
test('adapts each name and drops internal fields', async () => {
  for (const name of ['Exemplo', 'Outro nome', '']) {
    const service = new ExampleService({ getExample: async () => ({ name, internal: 123 }) });
    assert.deepEqual(await service.getExample(), { title: name });
  }
});
test('rejects invalid upstream payloads', async () => {
  for (const value of [null, false, {}, [], { name: 2 }, { name: null }, 'bad']) {
    const service = new ExampleService({ getExample: async () => value });
    await assert.rejects(service.getExample(), {
      name: 'BadGatewayException',
      message: 'Formato inválido na resposta do serviço de origem',
    });
  }
});
