import { DrizzleRepository } from './drizzle.repository';
import type { DrizzleDatabase } from '../database.types';
import { schools } from '../schema';

type School = typeof schools.$inferSelect;
type NewSchool = typeof schools.$inferInsert;

class SchoolsRepository extends DrizzleRepository<
  typeof schools,
  School,
  NewSchool
> {
  constructor(db: DrizzleDatabase) {
    super(db, schools);
  }
}

describe('DrizzleRepository.update', () => {
  function build() {
    const existing = { id: 'school-1', name: 'Escola' };
    const returning = jest
      .fn()
      .mockResolvedValue([{ ...existing, name: 'Nova' }]);
    const update = jest.fn().mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({ returning }),
      }),
    });
    const select = jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue([existing]),
        }),
      }),
    });
    const repository = new SchoolsRepository({
      update,
      select,
    } as unknown as DrizzleDatabase);
    return { repository, update, existing };
  }

  it('returns the current row, without sending an empty UPDATE, when there is nothing to change', async () => {
    const { repository, update, existing } = build();

    await expect(repository.update('school-1', {})).resolves.toEqual(existing);
    expect(update).not.toHaveBeenCalled();
  });

  it('sends the UPDATE when there are values', async () => {
    const { repository, update } = build();

    const row = await repository.update('school-1', { name: 'Nova' });

    expect(update).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({ name: 'Nova' });
  });
});
