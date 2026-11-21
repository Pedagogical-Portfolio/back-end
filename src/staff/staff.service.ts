import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { updateAccountDetails } from '../common/utils/update-account-details.util';
import { UpdateStaffRoleDto } from './dto/update-staff-role.dto';
import {
  resetAccountPassword,
  type PasswordResetResult,
} from '../common/utils/reset-account-password.util';

type StaffRole = 'teacher' | 'pedagogue' | 'principal';

const STAFF_ROLES: readonly string[] = ['teacher', 'pedagogue', 'principal'];

export interface PublicStaff {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  schoolId: string | null;
  status: string;
  createdAt: Date;
}

function toPublicStaff(user: User): PublicStaff {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role as StaffRole,
    schoolId: user.schoolId,
    status: user.status,
    createdAt: user.createdAt,
  };
}

@Injectable()
export class StaffService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly loginAttemptRepository: LoginAttemptRepository,
  ) {}

  // Confere tenant e papel à mão: UserRepository não é TenantScopedRepository.
  private async findStaffOrFail(schoolId: string, id: string): Promise<User> {
    const existing = await this.userRepository.findById(id);
    if (
      !existing ||
      !STAFF_ROLES.includes(existing.role) ||
      existing.schoolId !== schoolId
    ) {
      throw new NotFoundException('Usuário não encontrado');
    }
    return existing;
  }

  async resetPassword(
    schoolId: string,
    id: string,
  ): Promise<PasswordResetResult> {
    return resetAccountPassword(
      this.userRepository,
      this.loginAttemptRepository,
      await this.findStaffOrFail(schoolId, id),
    );
  }

  async update(
    schoolId: string,
    id: string,
    dto: UpdateStaffDto,
  ): Promise<PublicStaff> {
    await this.findStaffOrFail(schoolId, id);
    return toPublicStaff(
      await updateAccountDetails(this.userRepository, id, dto),
    );
  }

  async updateRole(
    schoolId: string,
    id: string,
    dto: UpdateStaffRoleDto,
  ): Promise<PublicStaff> {
    const existing = await this.findStaffOrFail(schoolId, id);

    if (existing.role === dto.role) {
      return toPublicStaff(existing);
    }

    // Só quem deixa de ser Professor precisa da checagem: os outros perfis nunca têm teacher_assignments.
    if (existing.role === 'teacher') {
      const activeAssignments =
        await this.teacherAssignmentRepository.findActiveForTeacher(
          schoolId,
          id,
          { pageSize: 1 },
        );
      if (activeAssignments.meta.total > 0) {
        throw new BadRequestException(
          'Remova as atribuições de turma antes de trocar o perfil de acesso',
        );
      }
    }

    const updated = await this.userRepository.update(id, { role: dto.role });
    if (!updated) {
      throw new NotFoundException('Usuário não encontrado');
    }
    return toPublicStaff(updated);
  }
}
