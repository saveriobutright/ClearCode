importScripts('/typescript.js', '/svelte.js');

const analyzer = import('./analysis.mjs');
const cache = {};
self.addEventListener('message', async ({ data }) => {
  try {
    const { analyze } = await analyzer;
    const model = analyze(self.ts, data.files, {
      readme: data.readme, configs: data.configs, parseSvelte: self.svelte.parse, semanticAreas: true, cache,
      onProgress: progress => self.postMessage({ progress }),
    });
    self.postMessage({ model });
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
});
