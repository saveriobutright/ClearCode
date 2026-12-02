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

test('downloads the root README from the same commit without counting it as a source file', async () => {
  const sha = 'a'.repeat(40);
  const readme = '# Library';
  const code = 'export const limit = 2;';
  const requests = [];
  const load = omitReadme => readRepository('https://github.com/example/library', undefined, async url => {
    requests.push(url);
    if (url.endsWith('commits/HEAD')) return Response.json({ sha, commit: { tree: { sha } } });
    if (url.endsWith('?recursive=1')) return Response.json({ tree: [
      { type: 'blob', mode: '100644', path: 'src/limit.js', size: code.length },
      { type: 'blob', mode: '100644', path: 'README.md', size: readme.length },
      { type: 'blob', mode: '100644', path: 'src/README.md', size: 12 },
    ] });
    if (url.endsWith('/' + sha + '/src/limit.js')) return new Response(code);
    if (url.endsWith('/' + sha + '/README.md')) return omitReadme ? new Response(null, { status: 404 }) : new Response(readme);
    throw new Error('Unexpected request: ' + url);
  });
  const result = await load(false);
  assert.deepEqual(result.readme, { path: 'README.md', text: readme });
  assert.deepEqual(result.files, [{ path: 'src/limit.js', text: code }]);
  assert.equal(result.omitted, 0);
  assert.equal((await load(true)).readme, undefined);
  assert.ok(!requests.some(url => url.endsWith('/src/README.md')));
});

