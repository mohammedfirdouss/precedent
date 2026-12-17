// Tokenizer, light English stemmer and stopwords. Pure: no Forge imports.

const STOPWORDS = new Set(
  `a about above after again against all also am an and any are aren't as at be because been before being
  below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during
  each etc few for from further get got had hadn't has hasn't have haven't having he her here hers herself him
  himself his how i if in instead into is isn't it it's its itself just let let's lets me more most mustn't my myself
  need needs no nor not now of off on once only or other ought our ours ourselves out over own per please same
  shall she should shouldn't so some such than that that's the their theirs them themselves then there these
  they this those through to too under until up upon us very via was wasn't we were weren't what when where
  which while who whom why will with won't would wouldn't you your yours yourself yourselves
  issue ticket task story epic jira todo eg ie add adds added adding new use used uses using make makes implement update
  updates change changes create creates allow allows handle handles set want wants able fix fixes`.split(/\s+/).filter(Boolean),
);

// Words whose negating meaning matters to conflict detection; never dropped as stopwords there.
export const NEGATIONS = new Set(['no', 'not', 'never', "don't", 'dont', "won't", 'wont', 'avoid', 'without', 'against', 'instead', 'reject', 'rejected']);

// Canonical names so "PostgreSQL" and "postgres" meet in the index.
const ALIASES: Record<string, string> = {
  postgresql: 'postgres', pg: 'postgres', psql: 'postgres',
  mongodb: 'mongo', dynamodb: 'dynamo', k8s: 'kubernetes', js: 'javascript', ts: 'typescript',
  oauth2: 'oauth', oidc: 'oidc', openid: 'oidc', 'single-sign-on': 'sso',
  ff: 'flag', featureflag: 'flag', launchdarkly: 'launchdarkly', gql: 'graphql',
  repo: 'repository', repos: 'repository', db: 'database', dbs: 'database', env: 'environment',
  idempotent: 'idempotency', idempotence: 'idempotency',
};

// Product and technology names are matched verbatim, never stemmed.
const KEEP = new Set([
  ...Object.values(ALIASES), 'postgres', 'mongo', 'mysql', 'mariadb', 'sqlite', 'cassandra', 'cockroachdb', 'redis',
  'kafka', 'rabbitmq', 'nats', 'sqs', 'pubsub', 'graphql', 'grpc', 'trpc', 'rest', 'soap', 'saml', 'oidc', 'sso',
  'aws', 'gcp', 'azure', 'eks', 'typescript', 'javascript', 'python', 'golang', 'java', 'kotlin', 'rust', 'ruby',
  'react', 'vue', 'angular', 'svelte', 'monorepo', 'polyrepo', 'kubernetes', 'gdpr', 'pci', 'vat', 'okta',
]);

/** Light suffix-stripping stemmer: enough to fold plurals and common verb forms. */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 3 || /\d/.test(w) || KEEP.has(w)) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('sses')) return w.slice(0, -2);
  if (w.endsWith('ing') && w.length > 5) {
    w = w.slice(0, -3);
    return undouble(w);
  }
  if (w.endsWith('ed') && w.length > 4) {
    w = w.slice(0, -2);
    return undouble(w);
  }
  if (w.endsWith('es') && /(?:ch|sh|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) w = w.slice(0, -1);
  if (w.endsWith('e') && w.length > 4) w = w.slice(0, -1);
  return w;
}

function undouble(w: string): string {
  if (/([bdfgmnprt])\1$/.test(w) && w.length > 3) return w.slice(0, -1);
  return w.endsWith('e') && w.length > 4 ? w.slice(0, -1) : w;
}

/** Lowercased raw words (keeps stopwords), with aliases applied. */
export function words(text: unknown): string[] {
  if (typeof text !== 'string' || !text) return [];
  const raw = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+(?:['-][a-z0-9]+)*/g);
  if (!raw) return [];
  const out: string[] = [];
  for (const r of raw) {
    const aliased = ALIASES[r];
    if (aliased) { out.push(aliased); continue; }
    if (r.includes('-') && !ALIASES[r]) out.push(...r.split('-').filter(Boolean));
    else out.push(r);
  }
  return out;
}

/** Content tokens: no stopwords, stemmed, length >= 2. */
export function tokenize(text: unknown): string[] {
  const out: string[] = [];
  for (const w of words(text)) {
    if (STOPWORDS.has(w) || w.length < 2) continue;
    const s = stem(w.replace(/'/g, ''));
    out.push(ALIASES[s] ?? s);
  }
  return out;
}

/** Tokens plus adjacent-token bigrams ("feature_flag"), for light phrase matching. */
export function terms(text: unknown): string[] {
  const toks = tokenize(text);
  const out = [...toks];
  for (let i = 0; i + 1 < toks.length; i++) out.push(`${toks[i]}_${toks[i + 1]}`);
  return out;
}

export function isStopword(w: string): boolean {
  return STOPWORDS.has(w.toLowerCase());
}

/** Map each content token back to a readable word from the text ("enterpris" -> "enterprise"), for display. */
export function surfaceWords(text: unknown): Map<string, string> {
  const out = new Map<string, string>();
  for (const w of words(text)) {
    const [t] = tokenize(w);
    if (t && !out.has(t)) out.set(t, w);
  }
  return out;
}
