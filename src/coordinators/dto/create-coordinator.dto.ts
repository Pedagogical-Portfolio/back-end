import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { CreateStaffAccountDto } from '../../common/dto/create-staff-account.dto';

export class CreateCoordinatorDto extends CreateStaffAccountDto {
  @ApiProperty()
  @IsUUID()
  schoolId: string;
}
