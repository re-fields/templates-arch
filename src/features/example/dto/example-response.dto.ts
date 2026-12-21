import { ApiProperty } from '@nestjs/swagger';

export class ExampleResponseDto {
  @ApiProperty({ example: 'Exemplo' })
  title!: string;
}
