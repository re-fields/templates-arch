import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from './auth';

@Public()
@SkipThrottle()
@ApiTags('health')
@Controller()
export class HealthController {
  private draining = false;
  beforeApplicationShutdown() {
    this.draining = true;
  }

  @Get('health-check')
  @ApiOkResponse({ schema: { example: { message: 'OK' } } })
  health() {
    return { message: 'OK' };
  }

  @Get('ready')
  ready() {
    if (this.draining) throw new ServiceUnavailableException();
    return { message: 'OK' };
  }
}
