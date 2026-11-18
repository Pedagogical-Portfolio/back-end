import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ASSESSMENT_JUSTIFICATION_MAX_LENGTH,
  SaveAssessmentEntriesDto,
} from './save-assessment-entries.dto';

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ACTION_ID = '22222222-2222-4222-8222-222222222222';
const TERM_ID = '33333333-3333-4333-8333-333333333333';

async function errorsFor(entry: Record<string, unknown>) {
  const dto = plainToInstance(SaveAssessmentEntriesDto, {
    termId: TERM_ID,
    entries: [{ studentId: STUDENT_ID, actionId: ACTION_ID, ...entry }],
  });
  return validate(dto, { whitelist: true });
}

describe('SaveAssessmentEntriesDto — justification', () => {
  it.each(['C', 'PC', 'NC'])(
    'accepts %s without justification',
    async (situation) => {
      expect(await errorsFor({ situation })).toHaveLength(0);
    },
  );

  it('requires a justification when the situation is "NA"', async () => {
    expect(await errorsFor({ situation: 'NA' })).not.toHaveLength(0);
  });

  it.each(['', '   '])(
    'rejects a blank justification (%j) for "NA"',
    async (justification) => {
      expect(
        await errorsFor({ situation: 'NA', justification }),
      ).not.toHaveLength(0);
    },
  );

  it('accepts "NA" with a justification, trimming the edges', async () => {
    const dto = plainToInstance(SaveAssessmentEntriesDto, {
      termId: TERM_ID,
      entries: [
        {
          studentId: STUDENT_ID,
          actionId: ACTION_ID,
          situation: 'NA',
          justification: '  Faltou.  ',
        },
      ],
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.entries[0].justification).toBe('Faltou.');
  });

  it('rejects a justification longer than the limit', async () => {
    const tooLong = 'a'.repeat(ASSESSMENT_JUSTIFICATION_MAX_LENGTH + 1);
    expect(
      await errorsFor({ situation: 'NA', justification: tooLong }),
    ).not.toHaveLength(0);
    expect(
      await errorsFor({
        situation: 'NA',
        justification: 'a'.repeat(ASSESSMENT_JUSTIFICATION_MAX_LENGTH),
      }),
    ).toHaveLength(0);
  });

  it.each(['C', 'PC', 'NC'])(
    'rejects a justification sent with %s',
    async (situation) => {
      expect(
        await errorsFor({ situation, justification: 'texto' }),
      ).not.toHaveLength(0);
    },
  );
});
