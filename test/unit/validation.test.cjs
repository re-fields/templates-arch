const { test } = require('node:test');
const assert = require('node:assert/strict');
const { integer } = require('../../dist/infrastructure/validation');
test('parses inclusive bounds and rejects non decimal syntax', () => {
  for (const raw of ['1', '10', '005']) assert.equal(integer('PORT', raw, 10), Number(raw));
  for (const raw of ['0', '11', '1.', ' 1', '1 ', '', 'bad']) {
    assert.throws(() => integer('PORT', raw, 10), { message: 'PORT deve ser um inteiro entre 1 e 10' });
  }
  assert.equal(integer('RETRIES', '0', 3, 0), 0);
});
