import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ run: vi.fn(), enqueued: [] as { name: string; statement: string }[], done: null as string[] | null }));
vi.mock('@forge/sql', () => {
  const migrationRunner = {
    enqueue: (name: string, statement: string) => { h.enqueued.push({ name, statement }); return migrationRunner; },
    getEnqueued: () => h.enqueued,
    run: h.run,
  };
  const execute = async () => { if (!h.done) throw new Error('no such table'); return { rows: h.done.map((name) => ({ name })) }; };
  return { migrationRunner, sql: { prepare: () => ({ execute }) } };
});

const site = vi.hoisted(() => ({ ari: 'site-a' }));
vi.mock('@forge/api', () => ({ getAppContext: () => ({ installationAri: site.ari }) }));

const { ensureSchema, runMigrations } = await import('../src/db/migrate');
const all = () => h.enqueued.map((m) => m.name);

describe('schema setup', () => {
  beforeEach(() => { vi.useFakeTimers(); h.run.mockReset(); h.done = null; vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('only uses statements that are safe to repeat', () => {
    expect(h.enqueued).toHaveLength(5);
    for (const m of h.enqueued) expect(m.statement).toMatch(/^CREATE (TABLE|INDEX) IF NOT EXISTS /);
  });

  it('makes no schema calls on a site that is already set up', async () => {
    h.done = all();
    await runMigrations();
    expect(h.run).not.toHaveBeenCalled();
  });

  it('finishes a half-done setup', async () => {
    h.done = all().slice(0, 3);
    h.run.mockResolvedValue([]);
    await runMigrations();
    expect(h.run).toHaveBeenCalledTimes(1);
  });

  it('waits for another request to finish instead of running setup again', async () => {
    h.run.mockRejectedValue(new Error('DDL rate limit exceeded'));
    const p = runMigrations();
    await vi.advanceTimersByTimeAsync(1000);
    h.done = all();
    await vi.runAllTimersAsync();
    await expect(p).resolves.toBeUndefined();
    expect(h.run).toHaveBeenCalledTimes(1);
  });

  it('gives up after three tries, then starts over on the next call', async () => {
    h.run.mockRejectedValue(new Error('down'));
    const failed = expect(ensureSchema()).rejects.toThrow('down');
    await vi.runAllTimersAsync();
    await failed;
    expect(h.run).toHaveBeenCalledTimes(3);
    h.run.mockReset().mockResolvedValue([]);
    await ensureSchema();
    await ensureSchema();
    expect(h.run).toHaveBeenCalledTimes(1);
    site.ari = 'site-b';
    await ensureSchema();
    expect(h.run).toHaveBeenCalledTimes(2);
  });
});
