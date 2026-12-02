importScripts('/typescript.js', '/svelte.js');

const analyzer = import('./analysis.mjs');
self.addEventListener('message', async ({ data }) => {
  try {
    const { analyze } = await analyzer;
    const model = analyze(self.ts, data.files, { readme: data.readme, parseSvelte: self.svelte.parse, semanticAreas: true });
    self.postMessage({ model });
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
});
