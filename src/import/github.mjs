import { t } from '../i18n.mjs';
import { isProjectReadme, isSource, readmeByteLimit, selectProjectConfigs, withinSourceLimits } from './source-files.mjs';

export const repositoryExample = 'https://github.com/JosephDoUrden/Book-Store-Project';

export function repositoryAddress(input) {
  let url;
  try { url = new URL(input.trim()); } catch { throw new Error(t('Incolla il link completo di una repo GitHub.')); }
  const match = /^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)\/?$/.exec(url.pathname);
  if (url.origin !== 'https://github.com' || url.username || url.password || !match) {
    throw new Error(t('Usa il link della repo, come https://github.com/proprietario/progetto.'));
  }
  const repo = match[2].replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..') throw new Error(t('Il nome della repo non è valido.'));
  return { owner: match[1], repo };
}

async function request(url, signal, fetcher) {
  const response = await fetcher(url, { signal, credentials: 'omit', redirect: 'error' });
  if (response.ok) return response;
  if (response.status === 404) throw new Error(t('Repo o file non accessibile. L’import da link supporta le repo pubbliche.'));
  if (response.status === 403 || response.status === 429) throw new Error(t('GitHub ha limitato le richieste. Riprova più tardi o usa Apri cartella.'));
  throw new Error('GitHub ha risposto con errore ' + response.status + '.');
}

export async function readRepository(address, signal, fetcher = fetch, cached) {
  const { owner, repo } = repositoryAddress(address);
  const base = 'https://api.github.com/repos/' + owner + '/' + repo;
  const commit = await (await request(base + '/commits/HEAD', signal, fetcher)).json();
  if (!/^[a-f\d]{40}$/i.test(commit.sha ?? '') || !/^[a-f\d]{40}$/i.test(commit.commit?.tree?.sha ?? '')) {
    throw new Error(t('GitHub non ha restituito un riferimento valido.'));
  }
  if (cached?.sha === commit.sha) return cached;
  const tree = await (await request(base + '/git/trees/' + commit.commit.tree.sha + '?recursive=1', signal, fetcher)).json();
  if (!Array.isArray(tree.tree)) throw new Error(t('GitHub non ha restituito l’elenco dei file.'));
  const blobs = tree.tree.filter(item => item.type === 'blob' && /^100(?:644|755)$/.test(item.mode)
    && Number.isSafeInteger(item.size) && item.size >= 0
    && typeof item.path === 'string' && item.path.split('/').every(part => part && !/[\\\u0000-\u001f]/.test(part)));
  const source = blobs.filter(item => isSource(item.path));
  const chosen = withinSourceLimits(source);
  if (!chosen.length) throw new Error(t('La repo non contiene sorgenti JavaScript, TypeScript o Svelte entro i limiti di importazione.'));
  const prefix = 'https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + commit.sha + '/';
  async function download(entry) {
    const response = await request(prefix + entry.path.split('/').map(encodeURIComponent).join('/'), signal, fetcher);
    const data = await response.arrayBuffer();
    if (data.byteLength !== entry.size) throw new Error(t('La dimensione di un file non corrisponde al commit.'));
    return { path: entry.path, text: new TextDecoder().decode(data) };
  }
  const files = [];
  for (let index = 0; index < chosen.length; index += 8) {
    const batch = await Promise.all(chosen.slice(index, index + 8).map(download));
    files.push(...batch);
  }
  const readmeEntry = blobs.find(item => isProjectReadme(item.path) && item.size <= readmeByteLimit);
  const readme = readmeEntry && await download(readmeEntry).catch(() => undefined);
  const configs = [];
  for (const entry of selectProjectConfigs(blobs)) {
    const config = await download(entry).catch(() => undefined);
    if (config) configs.push(config);
  }
  return { name: owner + '/' + repo, sha: commit.sha, files, readme, configs, omitted: source.length - files.length, truncated: tree.truncated === true };
}
