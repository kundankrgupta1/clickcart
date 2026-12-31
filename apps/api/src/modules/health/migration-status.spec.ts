import { pendingMigrations } from './migration-status';

const ds = (names: string[], tableExists: boolean, applied: string[]) =>
  ({
    options: { migrationsTableName: 'typeorm_migrations' },
    migrations: names.map((name) => ({ name })),
    query: jest.fn(async (sql: string) =>
      sql.includes('to_regclass') ? [{ t: tableExists ? 'typeorm_migrations' : null }] : applied.map((name) => ({ name })),
    ),
  }) as never;

describe('pendingMigrations (NFR-DB-001)', () => {
  it('lists migrations not recorded as applied', async () => {
    expect(await pendingMigrations(ds(['Baseline1', 'Next2'], true, ['Baseline1']))).toEqual(['Next2']);
  });

  it('is empty when every migration is applied', async () => {
    expect(await pendingMigrations(ds(['Baseline1'], true, ['Baseline1']))).toEqual([]);
  });

  it('treats everything as pending before the migrations table exists', async () => {
    expect(await pendingMigrations(ds(['Baseline1', 'Next2'], false, []))).toEqual(['Baseline1', 'Next2']);
  });

  it('reports a wrong migrations path instead of looking applied', async () => {
    const r = await pendingMigrations(ds([], true, []));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/no migration files found/);
  });
});
