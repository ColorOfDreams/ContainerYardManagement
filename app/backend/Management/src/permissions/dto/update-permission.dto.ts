import { PartialType } from '@nestjs/swagger';
import { CreatePermissionDto } from './create-permission.dto';
// Export class để sử dụng trong các file khác, class này kế thừa từ CreatePermissionDto và cho phép tất cả các trường của CreatePermissionDto là tùy chọ
// Mượn các trường của create để tạo ra 1 class update, nhưng tất cả các trường đều là optional - patch, put
export class UpdatePermissionDto extends PartialType(CreatePermissionDto) {}
