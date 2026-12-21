const js = require('@eslint/js');
const ts = require('typescript-eslint');
const globals = require('globals');

module.exports = [
  js.configs.recommended,
  ...ts.configs.recommended,
  { languageOptions: { globals: globals.node } },
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
];
