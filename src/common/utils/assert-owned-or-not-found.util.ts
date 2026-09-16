import { NotFoundException } from '@nestjs/common';

// "Só o autor mexe no próprio registro" — reimplementada de formas
// ligeiramente diferentes em PedagogicalRecordsService, DailyLogsService,
// ReportSubmissionsService e AnnouncementsService. 404 (não 403) de
// propósito: para outro professor/autor, um registro que não é dele não
// deveria nem parecer existir.
//
// `skipCheck` deixa quem chama decidir quando a regra não se aplica (ex.:
// Coordenador moderando) — cada tela hoje calcula essa condição de um jeito
// (`user.role === 'coordinator'`, `user.role !== 'teacher'`), então esta
// função não assume qual é; só aplica o resultado.
export function assertOwnedOrNotFound(
  ownerId: string,
  actingUserId: string,
  skipCheck: boolean,
  notFoundMessage: string,
): void {
  if (skipCheck) return;
  if (ownerId === actingUserId) return;
  throw new NotFoundException(notFoundMessage);
}
