import { Module } from '@nestjs/common';
import { ExampleController } from './example.controller';
import { ExampleProvider } from './example.provider';
import { ExampleService } from './example.service';

@Module({ controllers: [ExampleController], providers: [ExampleService, ExampleProvider] })
export class ExampleModule {}
