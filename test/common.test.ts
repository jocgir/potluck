// The group rules come from descaps-commun (copied into commun/; TODO: common/ once descaps-commun is in English). When that repository sits next to this one,
// the copy must be identical: change descaps-commun, then copy again (node ../descaps-commun/scripts/copier.mjs .).
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const script = '../descaps-commun/scripts/copier.mjs';
test('the copy of the shared group code is up to date', { skip: !existsSync(script) && 'descaps-commun is not next to this repository' }, () => {
  execFileSync('node', [script, '.', '--verifier'], { stdio: 'pipe' });
});

// The shared code (and Pigeon's tests) use a copy of this database's schema: it must follow schema.sql.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
test('the shared copy of the schema is the same as schema.sql', () => {
  const tables = (f: string) => { const s = readFileSync(f, 'utf8'); return s.slice(s.indexOf('CREATE TABLE')); };
  assert.equal(tables('commun/schema.sql'), tables('schema.sql'), 'Copy schema.sql into descaps-commun, then copy descaps-commun here and into Pigeon');
});
