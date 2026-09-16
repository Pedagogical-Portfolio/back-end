import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID } from 'class-validator';

// Sempre um recorte de um dia de uma turma — a tela "Diário" do Professor é
// sempre "hoje" (ou um dia específico), nunca uma lista paginada sem fim.
export class ListDailyLogsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  date: string;
}
