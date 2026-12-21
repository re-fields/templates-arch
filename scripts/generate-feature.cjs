const { existsSync, mkdirSync, rmdirSync, unlinkSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');

async function generateFeature(args) {
  const [name] = args;
  if (args.length !== 1 || !/^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/.test(name)) {
    throw new Error('Uso: npm run generate:feature -- nome-da-funcionalidade');
  }

  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name)) {
    throw new Error('Escolha um nome de funcionalidade válido no Windows.');
  }

  const className = name
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
  const featurePath = join(root, 'src', 'features', name);

  if (existsSync(featurePath)) {
    throw new Error(`Já existe código para "${name}" em src/features.`);
  }

  const files = [
    [
      join(featurePath, `${name}.controller.ts`),
      `import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ${className}Service } from './${name}.service';

@ApiTags('${name}')
@Controller('${name}')
export class ${className}Controller {
  constructor(private readonly service: ${className}Service) {}
}
`,
    ],
    [
      join(featurePath, `${name}.provider.ts`),
      `import { Injectable } from '@nestjs/common';
import { UpstreamClient } from '../../infrastructure/http/upstream.client';

@Injectable()
export class ${className}Provider {
  constructor(private readonly upstream: UpstreamClient) {}
}
`,
    ],
    [
      join(featurePath, `${name}.service.ts`),
      `import { Injectable } from '@nestjs/common';
import { ${className}Provider } from './${name}.provider';

@Injectable()
export class ${className}Service {
  constructor(private readonly provider: ${className}Provider) {}
}
`,
    ],
    [
      join(featurePath, `${name}.module.ts`),
      `import { Module } from '@nestjs/common';
import { ${className}Controller } from './${name}.controller';
import { ${className}Provider } from './${name}.provider';
import { ${className}Service } from './${name}.service';

@Module({
  controllers: [${className}Controller],
  providers: [${className}Service, ${className}Provider],
})
export class ${className}Module {}
`,
    ],
    [join(featurePath, 'dto', `${name}-request.dto.ts`), `export class ${className}RequestDto {}`],
    [join(featurePath, 'dto', `${name}-response.dto.ts`), `export class ${className}ResponseDto {}`],
    [
      join(root, 'test', 'integration', `${name}.test.cjs`),
      `const {test}=require('node:test');
const assert=require('node:assert/strict');
const {NestFactory}=require('@nestjs/core');
const {UpstreamModule}=require('../../dist/infrastructure/http/upstream.module');
const {readConfig}=require('../../dist/infrastructure/config');
const {${className}Module}=require('../../dist/features/${name}/${name}.module');
const {${className}Controller}=require('../../dist/features/${name}/${name}.controller');

test('${name} resolves its dependencies',async t=>{
  class TestModule {}
  const app=await NestFactory.createApplicationContext({
    module:TestModule,
    imports:[UpstreamModule.register(readConfig({APP_ENV:'test',AUTH_DISABLED:'true',LOG_LEVEL:'silent'})),${className}Module]
  },{logger:false,abortOnError:false});
  t.after(()=>app.close());
  assert.ok(app.get(${className}Controller) instanceof ${className}Controller);
});`,
    ],
  ];

  const prettier = require('prettier');
  const options = await prettier.resolveConfig(__filename);
  mkdirSync(join(root, 'src', 'features'), { recursive: true });
  mkdirSync(join(root, 'test', 'integration'), { recursive: true });
  mkdirSync(featurePath);
  const created = [];

  try {
    mkdirSync(join(featurePath, 'dto'));
    for (const [file, source] of files) {
      const contents = await prettier.format(source, { ...options, filepath: file });
      writeFileSync(file, contents, { flag: 'wx' });
      created.push(file);
    }
  } catch (error) {
    for (const file of created.reverse()) {
      unlinkSync(file);
    }
    rmdirSync(join(featurePath, 'dto'));
    rmdirSync(featurePath);
    throw error;
  }

  console.log(`Funcionalidade criada em src/features/${name}/.`);
  console.log(`Implemente as rotas e registre ${className}Module em src/infrastructure/app.module.ts.`);
}

generateFeature(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
