import { BadGatewayException, Injectable } from '@nestjs/common';
import { ExampleProvider } from './example.provider';

@Injectable()
export class ExampleService {
  constructor(private readonly provider: ExampleProvider) {}

  async getExample(search?: string) {
    const data = await this.provider.getExample(search);
    if (!data || typeof data !== 'object' || !('name' in data) || typeof data.name !== 'string') {
      throw new BadGatewayException('Formato inválido na resposta do serviço de origem');
    }

    return { title: data.name };
  }
}
