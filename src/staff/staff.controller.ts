import { Body, Controller, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { StaffService } from './staff.service';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { UpdateStaffRoleDto } from './dto/update-staff-role.dto';

// Edição de contas de Professor/Pedagogo já criadas — a criação em si
// continua em POST /teachers e POST /pedagogues (cada um com sua senha
// temporária). Só o Coordenador da própria escola edita (seção 2.1).
@ApiTags('Staff')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @ApiOperation({
    summary: 'Atualiza nome/e-mail/telefone de um Professor ou Pedagogo',
  })
  @Audit('User.updateStaff', 'User')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
  ) {
    return this.staffService.update(schoolId, id, dto);
  }

  @ApiOperation({
    summary: 'Troca o perfil de acesso entre Professor e Pedagogo',
  })
  @Audit('User.updateStaffRole', 'User')
  @Patch(':id/role')
  updateRole(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: UpdateStaffRoleDto,
  ) {
    return this.staffService.updateRole(schoolId, id, dto);
  }
}
