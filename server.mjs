import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const routes = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/interface.mjs', ['interface.mjs', 'text/javascript']],
  ['/theme.js', ['theme.js', 'text/javascript']],
  ['/analyzer-worker.js', ['analyzer-worker.js', 'text/javascript']],
  ['/analysis.mjs', ['analysis.mjs', 'text/javascript']],
  ['/scene.mjs', ['scene.mjs', 'text/javascript']],
  ['/graph-view.mjs', ['graph-view.mjs', 'text/javascript']],
  ['/operations.mjs', ['operations.mjs', 'text/javascript']],
  ['/github.mjs', ['github.mjs', 'text/javascript']],
  ['/guide-pdf.mjs', ['guide-pdf.mjs', 'text/javascript']],
  ['/teaching.mjs', ['teaching.mjs', 'text/javascript']],
  ['/exercise.mjs', ['exercise.mjs', 'text/javascript']],
  ['/svelte.js', ['node_modules/svelte/compiler/index.js', 'text/javascript']],
  ['/demo.mjs', ['demo.mjs', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/typescript.js', ['node_modules/typescript/lib/typescript.js', 'text/javascript']],
]);

const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const route = routes.get(request.url);
  if (request.method !== 'GET' || !route) {
    response.writeHead(404).end();
    return;
  }
  try {
    const [file, type] = route;
    const content = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src https://api.github.com https://raw.githubusercontent.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    }).end(content);
  } catch (error) {
    console.error(error.message);
    response.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log('Apri http://127.0.0.1:' + port));
