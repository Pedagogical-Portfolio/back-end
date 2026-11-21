import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { userRoleEnum } from '../../database/schema';

export class ListSupportUsersQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: userRoleEnum.enumValues })
  @IsOptional()
  @IsIn(userRoleEnum.enumValues)
  role?: (typeof userRoleEnum.enumValues)[number];
}
