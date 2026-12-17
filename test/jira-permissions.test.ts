import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestJira = vi.hoisted(() => vi.fn());
const asUserJira = vi.hoisted(() => vi.fn((...a: unknown[]) => requestJira(...a)));
vi.mock('@forge/api', () => ({
  default: { asApp: () => ({ requestJira }), asUser: () => ({ requestJira: asUserJira }) },
  route: (s: TemplateStringsArray, ...v: unknown[]) => String.raw(s, ...v),
}));
const { browsableKeys, getComments, getIssue, relatedFromFields } = await import('../src/integrations/jira');

const res = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

/** Fake Jira: `issues` exist, `allowed` ids are browsable by the user. */
function jira(issues: Record<string, string>, allowed: number[]) {
  requestJira.mockImplementation(async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    if (url.includes('bulkfetch')) return res(200, { issues: body.issueIdsOrKeys.filter((k: string) => issues[k]).map((k: string) => ({ id: issues[k], key: k })) });
    return res(200, { globalPermissions: [], projectPermissions: [{ permission: 'BROWSE_PROJECTS', projects: [], issues: body.projectPermissions[0].issues.filter((i: number) => allowed.includes(i)) }] });
  });
}

beforeEach(() => { requestJira.mockReset(); asUserJira.mockClear(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

describe('Jira permission checks', () => {
  it('returns only keys that exist and the user may browse, asking about that user', async () => {
    jira({ 'A-1': '1', 'SEC-1': '2' }, [1]);
    expect([...(await browsableKeys('u-1', ['A-1', 'SEC-1', 'GONE-1', 'A-1']))]).toEqual(['A-1']);
    expect(JSON.parse(requestJira.mock.calls[1][1].body)).toEqual({ accountId: 'u-1', projectPermissions: [{ permissions: ['BROWSE_PROJECTS'], issues: [1, 2] }] });
    expect(asUserJira).toHaveBeenCalledTimes(1);
  });

  it('looks keys up in batches of 100', async () => {
    const keys = Array.from({ length: 150 }, (_, i) => `A-${i + 1}`);
    jira(Object.fromEntries(keys.map((k, i) => [k, String(i + 1)])), keys.map((_, i) => i + 1));
    expect((await browsableKeys('u-1', keys)).size).toBe(150);
  });

  it('hides everything when the user is unknown or Jira fails', async () => {
    expect((await browsableKeys(undefined, ['A-1'])).size).toBe(0);
    expect(requestJira).not.toHaveBeenCalled();
    requestJira.mockResolvedValue(res(500, {}));
    expect((await browsableKeys('u-1', ['A-1'])).size).toBe(0);
  });

  it('lets the Forge consent error through so the user is prompted', async () => {
    const consent = Object.assign(new Error('auth'), { name: 'NEEDS_AUTHENTICATION_ERR' });
    jira({ 'A-1': '1' }, [1]);
    asUserJira.mockRejectedValueOnce(consent).mockRejectedValueOnce(consent);
    await expect(getIssue('GONE-1')).rejects.toBe(consent);
    await expect(browsableKeys('u-1', ['A-1'])).rejects.toBe(consent);
  });

  it('keeps issues that moved to a new key', async () => {
    requestJira.mockImplementation(async (url: string, init?: { body: string }) => {
      if (url.includes('bulkfetch')) return res(200, { issues: [{ id: '5', key: 'NEW-1' }, { id: '6', key: 'A-1' }] });
      if (url.includes('permissions/check')) return res(200, { projectPermissions: [{ permission: 'BROWSE_PROJECTS', issues: JSON.parse(init!.body).projectPermissions[0].issues }] });
      return url.includes('OLD-1') ? res(200, { id: '5', key: 'NEW-1' }) : res(404, {});
    });
    expect([...(await browsableKeys('u-1', ['OLD-1', 'A-1', 'GONE-1']))].sort()).toEqual(['A-1', 'OLD-1']);
  });

  it('reads an issue as the user, where Jira answers 404 for hidden and missing alike', async () => {
    asUserJira.mockResolvedValueOnce(res(404, {}));
    await expect(getIssue('NO-1')).rejects.toThrow('NO-1 does not exist or you do not have permission to see it.');
    expect(asUserJira).toHaveBeenCalledTimes(1);
  });

  it('drops mention names from comments', async () => {
    const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { id: 'x', text: '@Ada Okafor' } }, { type: 'text', text: ' and I agreed to use OIDC.' }] }] };
    requestJira.mockResolvedValue(res(200, { total: 1, comments: [{ id: '1', author: { accountId: 'a' }, body, created: '', visibility: { type: 'role', value: 'Administrators' } }] }));
    expect((await getComments('A-1'))[0]).toMatchObject({ body: '@user and I agreed to use OIDC.', restricted: true });
  });
});

describe('relatedFromFields', () => {
  it('reads links, parent and subtasks, blockers first', () => {
    const i = (key: string) => ({ key, fields: { summary: `About ${key}` } });
    const blocks = { inward: 'is blocked by', outward: 'blocks' };
    const out = relatedFromFields({ parent: i('A-1'), subtasks: [i('A-2')], issuelinks: [
      { type: { inward: 'relates to', outward: 'relates to' }, outwardIssue: i('A-5') },
      { type: blocks, outwardIssue: i('A-4') }, { type: blocks, inwardIssue: i('A-3') }] }, 'https://s');
    expect(out.map((r) => [r.key, r.relation])).toEqual([['A-3', 'blocked by'], ['A-4', 'blocks'], ['A-1', 'parent'], ['A-2', 'child'], ['A-5', 'relates to']]);
    expect(out[0]).toMatchObject({ title: 'About A-3', url: 'https://s/browse/A-3' });
    expect(relatedFromFields({}, null)).toEqual([]);
    expect(relatedFromFields({ subtasks: {}, issuelinks: [null, {}], parent: {} }, null)).toEqual([]);
  });
});
