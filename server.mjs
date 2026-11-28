import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceRoot = fileURLToPath(new URL('./src/', import.meta.url));
const types = new Map([['.js', 'text/javascript'], ['.mjs', 'text/javascript'], ['.css', 'text/css']]);
const routes = new Map([
  ['/', [join(sourceRoot, 'ui', 'index.html'), 'text/html']],
  ['/svelte.js', [new URL('./node_modules/svelte/compiler/index.js', import.meta.url), 'text/javascript']],
  ['/typescript.js', [new URL('./node_modules/typescript/lib/typescript.js', import.meta.url), 'text/javascript']],
]);
for (const entry of await readdir(sourceRoot, { recursive: true, withFileTypes: true })) {
  const type = types.get(extname(entry.name));
  if (!entry.isFile() || !type) continue;
  const file = join(entry.parentPath, entry.name);
  const path = relative(sourceRoot, file).split(sep).map(encodeURIComponent).join('/');
  routes.set('/src/' + path, [file, type]);
}

const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const route = routes.get(request.url);
  if (request.method !== 'GET' || !route) {
    response.writeHead(404).end();
    return;
  }
  try {
    const [file, type] = route;
    const content = await readFile(file);
    response.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src https://api.github.com https://raw.githubusercontent.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    }).end(content);
  } catch (error) {
    console.error(error.message);
    response.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', function () {
  console.log('Apri http://127.0.0.1:' + this.address().port);
});
