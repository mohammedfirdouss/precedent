import { describe, expect, it, vi } from 'vitest';

vi.mock('@forge/api', () => ({ default: { asApp: () => ({}) }, route: () => '' }));
const { adfToText } = await import('../src/integrations/jira');

describe('adfToText', () => {
  it('flattens paragraphs, lists, mentions and decision items', () => {
    const doc = {
      type: 'doc', version: 1, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, { type: 'mention', attrs: { id: 'x', text: '@Ada' } }] },
        { type: 'bulletList', content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] },
        ] },
        { type: 'decisionList', content: [{ type: 'decisionItem', attrs: { state: 'DECIDED' }, content: [{ type: 'text', text: 'Use OIDC' }] }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'line' }, { type: 'hardBreak' }, { type: 'text', text: 'break' }] },
      ],
    };
    expect(adfToText(doc)).toBe('Hi @Ada\n- one\n- two\nDecision: Use OIDC\nline\nbreak');
  });
  it('passes strings through and never throws on junk', () => {
    expect(adfToText('plain')).toBe('plain');
    for (const j of [null, undefined, 5, {}, { content: 'nope' }, { type: 'text' }, [1, 2]]) expect(() => adfToText(j)).not.toThrow();
  });
});
