import { t } from '../i18n.mjs';

let idleWorker;

export function analyzeFiles(files, readme, signal, configs = [], onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = idleWorker ?? new Worker('/src/analysis/analyzer-worker.js');
    idleWorker = undefined;
    function finish(handler, value, reusable = false) {
      signal.removeEventListener('abort', onAbort);
      worker.onmessage = worker.onerror = null;
      if (reusable && !idleWorker) idleWorker = worker;
      else worker.terminate();
      handler(value);
    }
    function onAbort() { finish(reject, signal.reason); }
    signal.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = ({ data }) => {
      if (typeof data.progress === 'number') onProgress(data.progress);
      else if (data.error) finish(reject, new Error(data.error));
      else finish(resolve, data.model, true);
    };
    worker.onerror = () => finish(reject, new Error(t("Impossibile avviare l'analisi in background.")));
    worker.postMessage({ files, readme, configs });
  });
}
