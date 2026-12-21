import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiGatewayTimeoutResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ExampleService } from './example.service';
import { ExampleResponseDto } from './dto/example-response.dto';
import { ExampleRequestDto } from './dto/example-request.dto';

@ApiTags('example')
@Controller('example')
export class ExampleController {
  constructor(private readonly service: ExampleService) {}

  @Get()
  @ApiOkResponse({ type: ExampleResponseDto })
  @ApiBadGatewayResponse({ description: 'Falha no serviço de origem' })
  @ApiGatewayTimeoutResponse({ description: 'Tempo limite do serviço de origem excedido' })
  getExample(@Query() query: ExampleRequestDto): Promise<ExampleResponseDto> {
    return this.service.getExample(query.search);
  }
}
