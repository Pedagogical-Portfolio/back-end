import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional } from 'class-validator';
import { CsvUuidList } from '../../common/decorators/csv-uuid-list.decorator';

export const STUDENTS_WITHOUT_RECORDS_DAYS = [7, 15, 30] as const;

export class StudentsWithoutRecordsQueryDto {
  @ApiPropertyOptional({ enum: STUDENTS_WITHOUT_RECORDS_DAYS })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(STUDENTS_WITHOUT_RECORDS_DAYS)
  days?: number;

  @CsvUuidList()
  classroomIds?: string[];

  @CsvUuidList()
  teacherIds?: string[];

  // Coordenador escolhe (default 'student', nominal); Diretor sempre recebe
  // 'classroom' — o serviço ignora este campo para esse papel, nunca confia
  // no cliente para a regra de privacidade (seção RBAC do Bloco 2: Diretor
  // nunca vê conteúdo/identificação de aluno individual).
  @ApiPropertyOptional({
    enum: ['student', 'classroom'],
    description: 'Ignorado para o Diretor — o servidor força "classroom".',
  })
  @IsOptional()
  @IsIn(['student', 'classroom'])
  groupBy?: 'student' | 'classroom';
}
