// The group rules come from descaps-common (formerly descaps-commun). When that repository sits next to this one,
// the copy must be identical: change descaps-common, then copy again (node ../descaps-common/scripts/copy.mjs .).
// TODO: this app still holds the older French copy in commun/. Once jocgir/descaps-common#1 merges, copy again
// (that writes common/ and common/ORIGIN), delete commun/, and this test runs again.
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const script = '../descaps-common/scripts/copy.mjs';
const skip = !existsSync(script) ? 'descaps-common is not next to this repository'
  : !existsSync('common/ORIGIN') ? 'the copy here is still the older commun/: copy descaps-common again first' : false;
test('the copy of the shared group code is up to date', { skip }, () => {
  execFileSync('node', [script, '.', '--check'], { stdio: 'pipe' });
});

// The shared code (and Pigeon's tests) use a copy of this database's schema: it must follow schema.sql.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
test('the shared copy of the schema is the same as schema.sql', () => {
  const tables = (f: string) => { const s = readFileSync(f, 'utf8'); return s.slice(s.indexOf('CREATE TABLE')); };
  assert.equal(tables('commun/schema.sql'), tables('schema.sql'), 'Copy schema.sql into descaps-commun, then copy descaps-commun here and into Pigeon');
});
