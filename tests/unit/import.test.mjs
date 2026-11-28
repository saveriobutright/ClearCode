import assert from 'node:assert/strict';
import test from 'node:test';
import { isSource, withinSourceLimits } from '../../src/import/source-files.mjs';
import { readRepository, repositoryAddress } from '../../src/import/github.mjs';

test('filters unsupported source files and enforces the import limits', () => {
  for (const path of ['src/Counter.svelte', 'src/index.ts', 'src/Main.jsx']) assert.ok(isSource(path));
  for (const path of ['node_modules/index.js', 'src/lib.min.js', 'src/types.d.ts', 'src/main.rs']) assert.ok(!isSource(path));

  const files = [{ size: 300_001 }, ...Array.from({ length: 20 }, () => ({ size: 300_000 }))];
  assert.deepEqual(withinSourceLimits(files), files.slice(1, 17));
  assert.equal(withinSourceLimits(Array.from({ length: 251 }, () => ({ size: 1 }))).length, 250);
});

test('parses public GitHub repository URLs and rejects other hosts', () => {
  assert.deepEqual(repositoryAddress('https://github.com/example/clearcode.git'), { owner: 'example', repo: 'clearcode' });
  assert.throws(() => repositoryAddress('https://example.org/example/clearcode'));
});

test('reuses a cached GitHub import when the commit is unchanged', async () => {
  const sha = 'a'.repeat(40);
  const cached = { sha, files: [] };
  const requests = [];
  const result = await readRepository('https://github.com/example/clearcode', undefined, async url => {
    requests.push(url);
    return Response.json({ sha, commit: { tree: { sha } } });
  }, cached);

  assert.equal(result, cached);
  assert.deepEqual(requests, ['https://api.github.com/repos/example/clearcode/commits/HEAD']);
});

