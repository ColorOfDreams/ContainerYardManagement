import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
// Hàm kiểm tra dữ liệu đầu vào 
import { IsOptional, IsString, Matches } from 'class-validator';

export class CreatePermissionDto {
  @ApiProperty({ example: 'container:create' })
  // Kiểm tra dữ liệu đầu vào có phải là string hay không
  @IsString()
  // Kiểm tra có đngs đúng định dạng code hay không, code phải có dạng: <module>:<action>
  @Matches(/^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/)
  code: string;

  @ApiProperty() @IsString() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}
