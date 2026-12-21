import { Injectable } from '@nestjs/common';
import { UpstreamClient } from '../../infrastructure/http/upstream.client';

@Injectable()
export class ExampleProvider {
  constructor(private readonly upstream: UpstreamClient) {}

  getExample(search?: string): Promise<unknown> {
    return this.upstream.request('GET', 'example', { query: search ? { search } : undefined });
  }
}
