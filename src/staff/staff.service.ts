import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { UpdateStaffRoleDto } from './dto/update-staff-role.dto';

type StaffRole = 'teacher' | 'pedagogue';

// Projeção pública do usuário — nunca expõe passwordHash (mesmo shape de
// PublicTeacher/PublicPedagogue, mas com o role explícito: a tela unificada
// "Usuários" precisa saber qual perfil cada linha tem).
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

// Único ponto que edita dados básicos ou troca o perfil de acesso entre
// Professor e Pedagogo — TeachersController/PedagoguesController continuam
// só com criar/listar/ativar-desativar (cada um do seu próprio papel);
// isso aqui é a única operação que atravessa os dois.
@Injectable()
export class StaffService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
  ) {}

  // Confere tenant e papel manualmente (UserRepository não é
  // TenantScopedRepository) — mesmo padrão de TeachersService.toggleStatus.
  private async findStaffOrFail(schoolId: string, id: string): Promise<User> {
    const existing = await this.userRepository.findById(id);
    if (
      !existing ||
      (existing.role !== 'teacher' && existing.role !== 'pedagogue') ||
      existing.schoolId !== schoolId
    ) {
      throw new NotFoundException('Usuário não encontrado');
    }
    return existing;
  }

  async update(
    schoolId: string,
    id: string,
    dto: UpdateStaffDto,
  ): Promise<PublicStaff> {
    await this.findStaffOrFail(schoolId, id);

    if (dto.email) {
      const emailOwner = await this.userRepository.findByEmail(dto.email);
      if (emailOwner && emailOwner.id !== id) {
        throw new ConflictException('Já existe um usuário com este e-mail');
      }
    }

    const updated = await this.userRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.email !== undefined ? { email: dto.email } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
    });
    if (!updated) {
      throw new NotFoundException('Usuário não encontrado');
    }
    return toPublicStaff(updated);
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

    // Só Professor -> Pedagogo precisa da checagem: um Pedagogo nunca tem
    // teacher_assignments pra começo de conversa.
    if (existing.role === 'teacher' && dto.role === 'pedagogue') {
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
