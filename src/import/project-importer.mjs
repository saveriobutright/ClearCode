import { t } from '../i18n.mjs';
import { $ } from '../ui/dom.mjs';
import { openDialog, toast } from '../ui/interface.mjs';
import { readRepository, repositoryAddress, repositoryExample } from './github.mjs';
import { isProjectReadme, isSource, readmeByteLimit, selectProjectConfigs, withinSourceLimits } from './source-files.mjs';

import { analyzeFiles } from './analyze-files.mjs';

function setActivity(message) {
  const activity = $('#activity');
  activity.hidden = !message;
  activity.textContent = t(message);
  $('#cancel-import').hidden = !message;
  $('.workspace').setAttribute('aria-busy', String(Boolean(message)));
}

const progress = percentage => setActivity(t('Analisi dei sorgenti') + ' ' + percentage + '%');

export function createProjectImporter(loadProject) {
  let controller, activeRepo;
  const repoCache = new Map();

  function cancel() {
    controller?.abort();
    activeRepo = undefined;
    setActivity('');
  }
  function beginImport() {
    controller?.abort();
    controller = new AbortController();
    return controller.signal;
  }

  async function importFolder(event) {
    const selected = Array.from(event.target.files);
    event.target.value = '';
    if (!selected.length) return;
    const signal = beginImport();
    setActivity('Analisi della cartella…');
    const relative = file => file.webkitRelativePath.split('/').slice(1).join('/');
    const source = selected.filter(file => isSource(relative(file)));
    const eligible = withinSourceLimits(source);
    if (!eligible.length) {
      setActivity('');
      toast(t('Nessun sorgente JavaScript, TypeScript o Svelte nella selezione.'), { error: true, undo: () => $('#folder').click(), action: t('Scegli cartella') });
      return;
    }
    try {
      const files = (await Promise.all(eligible.map(async file => ({ path: relative(file), text: await file.text() }))))
        .filter(file => !file.path.startsWith('public/') || !/(?:license|copyright|generated|emscripten)/i.test(file.text.slice(0, 2600))
          || !/\.js$/i.test(file.path));
      if (signal.aborted) return;
      if (!files.length) throw new Error(t('La selezione contiene solo script statici generati o di terze parti.'));
      const readmeFile = selected.find(file => isProjectReadme(relative(file)) && file.size <= readmeByteLimit);
      const readme = readmeFile && await readmeFile.text().then(text => ({ path: relative(readmeFile), text }), () => undefined);
      if (signal.aborted) return;
      const configs = await Promise.all(selectProjectConfigs(selected, relative)
        .map(async file => ({ path: relative(file), text: await file.text() })));
      const analyzed = await analyzeFiles(files, readme, signal, configs, progress);
      if (signal.aborted) return;
      activeRepo = undefined;
      const warnings = [];
      if (selected.some(file => /\.rs$/i.test(relative(file).split('/').at(-1)) && !relative(file).split('/').includes('target'))) {
        warnings.push(t('Sorgenti Rust esclusi da questa analisi'));
      }
      const title = selected[0].webkitRelativePath.split('/')[0];
      const fingerprint = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(configs.length ? [title, files, readme, configs] : [title, files, readme])));
      if (signal.aborted) return;
      const id = 'folder:' + Array.from(new Uint8Array(fingerprint), byte => byte.toString(16).padStart(2, '0')).join('');
      loadProject({ id, source: 'Cartella locale', title, model: analyzed, omitted: source.length - files.length, warnings });
      toast(t('Cartella analizzata'));
    } catch (error) {
      if (!signal.aborted) toast(error.message, { error: true, undo: () => $('#folder').click(), action: t('Scegli cartella') });
    } finally {
      if (!signal.aborted) setActivity('');
    }
  }

  const repoField = $('#repo-url');
  const githubDialog = $('#github');
  function repoError(message) {
    const error = $('#github-error');
    error.textContent = message;
    error.hidden = !message;
    repoField.setAttribute('aria-invalid', String(Boolean(message)));
  }
  function openGitHub() { openDialog(githubDialog, repoField); }
  repoField.addEventListener('input', () => repoError(''));
  async function importGitHub(event) {
    event.preventDefault();
    let address;
    try { address = repositoryAddress(repoField.value); } catch (error) {
      repoError(error.message);
      repoField.focus();
      return;
    }
    repoError('');
    const url = repoField.value;
    const key = (address.owner + '/' + address.repo).toLowerCase();
    const signal = beginImport();
    const cached = repoCache.get(key);
    githubDialog.close();
    if (cached && activeRepo !== key) showRepository(key, cached);
    setActivity(cached ? 'Controllo aggiornamenti su GitHub…' : 'Download e analisi dei sorgenti…');
    try {
      const result = await readRepository(url, AbortSignal.any([signal, AbortSignal.timeout(30000)]), fetch, cached);
      if (signal.aborted || cached?.sha === result.sha) return;
      const analyzed = await analyzeFiles(result.files, result.readme, signal, result.configs, progress);
      if (signal.aborted) return;
      const { name, sha, omitted, truncated } = result;
      const entry = { name, sha, omitted, truncated, model: analyzed };
      repoCache.delete(key);
      if (repoCache.size >= 3) repoCache.delete(repoCache.keys().next().value);
      repoCache.set(key, entry);
      showRepository(key, entry, Boolean(cached));
      toast(cached ? t('Repository aggiornata') : t('Repository analizzata'));
    } catch (error) {
      if (signal.aborted) return;
      const reason = error.name === 'TimeoutError' || error instanceof TypeError
        ? t('GitHub non è raggiungibile. Puoi usare una copia locale.')
        : error.message;
      if (cached) toast(t('Aggiornamento non disponibile. Stai usando l’ultima copia aperta.'), { error: true });
      else {
        repoError(reason);
        if (!$('#commands').open) openGitHub();
        else toast(reason, { error: true });
      }
    } finally {
      if (!signal.aborted) setActivity('');
    }
  }

  function showRepository(key, entry, preserve = false) {
    activeRepo = key;
    const warnings = entry.truncated ? [t('Elenco parziale dei sorgenti')] : [];
    loadProject({ id: 'github:' + key, source: 'GitHub', title: entry.name, model: entry.model, omitted: entry.omitted, warnings, preserve });
  }

  $('#cancel-import').addEventListener('click', () => { cancel(); toast(t('Analisi annullata')); });
  $('#folder').addEventListener('change', importFolder);
  $('#show-github').addEventListener('click', openGitHub);
  $('#open-folder').addEventListener('click', () => $('#folder').click());
  $('#repo-example').addEventListener('click', () => {
    repoField.value = repositoryExample;
    $('#github-form').requestSubmit();
  });
  $('#github-form').addEventListener('submit', importGitHub);
  async function restore(read) {
    const signal = beginImport();
    activeRepo = undefined;
    setActivity(t('Apertura del progetto salvato.'));
    try {
      const project = await read();
      if (signal.aborted) return;
      if (!project) throw new Error(t('La copia locale del progetto non è disponibile.'));
      loadProject(project);
      return true;
    } catch (error) {
      if (!signal.aborted) toast(error.message, { error: true });
    } finally {
      if (!signal.aborted) setActivity('');
    }
  }
  return { cancel, openGitHub, restore };
}
