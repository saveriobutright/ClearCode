import { createServer } from 'node:http';
import { readAppAsset } from './app-assets.mjs';

const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const asset = await readAppAsset(request.url.split('?', 1)[0], request.method);
  response.writeHead(asset.status, asset.headers).end(asset.body);
}).listen(port, '127.0.0.1', function () {
  console.log('Apri http://127.0.0.1:' + this.address().port);
});
