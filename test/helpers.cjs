const { readConfig: read } = require('../dist/infrastructure/config');

exports.readConfig = (env = {}) =>
  read({
    APP_ENV: 'test',
    SWAGGER_ENABLED: 'false',
    ...(env.AUTH_ISSUER ? {} : { AUTH_DISABLED: 'true' }),
    ...env,
  });
