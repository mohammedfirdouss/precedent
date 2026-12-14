import { describe, expect, it } from 'vitest';
import { stem, terms, tokenize } from '../src/core/text';

describe('text', () => {
  it('drops stopwords and folds plurals and verb forms', () => {
    expect(tokenize('We are batching the retries for webhooks')).toEqual(['batch', 'retry', 'webhook']);
    expect(stem('payments')).toBe(stem('payment'));
    expect(stem('decided')).toBe(stem('decides'));
  });
  it('canonicalises aliases', () => {
    expect(tokenize('PostgreSQL')).toEqual(tokenize('postgres'));
    expect(tokenize('MongoDB')).toEqual(['mongo']);
  });
  it('emits bigrams', () => {
    expect(terms('feature flags service')).toContain(`${tokenize('feature')[0]}_flag`);
  });
  it('never throws on junk', () => {
    for (const junk of [undefined, null, 42, {}, '', '!!!', '\u0000￿', 'a'.repeat(100000), '🤖🔥 ünïcødé']) {
      expect(() => terms(junk)).not.toThrow();
    }
  });
});
