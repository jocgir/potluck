// The group rules come from descaps-common (formerly descaps-commun). When that repository sits next to this one,
// the copy must be identical: change descaps-common, then copy again (node ../descaps-common/scripts/copy.mjs .).
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const script = '../descaps-common/scripts/copy.mjs';
test('the copy of the shared group code is up to date', { skip: !existsSync(script) && 'descaps-common is not next to this repository' }, () => {
  execFileSync('node', [script, '.', '--check'], { stdio: 'pipe' });
});

// The shared code (and Pigeon's tests) use a copy of this database's schema: it must follow schema.sql.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
test('the shared copy of the schema is the same as schema.sql', () => {
  const tables = (f: string) => { const s = readFileSync(f, 'utf8'); return s.slice(s.indexOf('CREATE TABLE')); };
  assert.equal(tables('common/schema.sql'), tables('schema.sql'), 'Copy schema.sql into descaps-common, then copy descaps-common here and into Pigeon');
});
