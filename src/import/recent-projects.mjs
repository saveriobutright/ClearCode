const limit = 5;
const activeKey = 'clearcode.active-project';
const viewKey = id => 'clearcode.project-view.' + id;
let database;

function openDatabase() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('clearcode-projects', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'id' });
      request.result.createObjectStore('recent', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction(mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['projects', 'recent'], mode);
    const result = action(tx.objectStore('projects'), tx.objectStore('recent'));
    tx.oncomplete = () => resolve(result());
    tx.onabort = () => reject(tx.error);
  });
}

const newestFirst = (a, b) => b.opened - a.opened;
function readView(id) {
  try { return JSON.parse(localStorage.getItem(viewKey(id))); } catch { return undefined; }
}
function forgetView(id) {
  try { localStorage.removeItem(viewKey(id)); } catch {}
}

export const recentProjects = {
  active() {
    try { return localStorage.getItem(activeKey); } catch { return undefined; }
  },
  remember(id) {
    try {
      if (id) localStorage.setItem(activeKey, id);
      else localStorage.removeItem(activeKey);
    } catch {}
  },
  list() {
    return transaction('readonly', (_projects, recent) => {
      const request = recent.getAll();
      return () => request.result.sort(newestFirst);
    });
  },
  read(id) {
    return transaction('readonly', (projects, recent) => {
      const project = projects.get(id);
      const info = recent.get(id);
      return () => project.result && info.result ? { ...project.result, resume: readView(id) ?? info.result.view } : undefined;
    });
  },
  save(project, view) {
    const { id, title, source } = project;
    const removed = [];
    return transaction('readwrite', (projects, recent) => {
      projects.put(project);
      recent.put({ id, title, source, view, opened: Date.now() });
      const request = recent.getAll();
      request.onsuccess = () => {
        for (const entry of request.result.sort(newestFirst).slice(limit)) {
          recent.delete(entry.id);
          projects.delete(entry.id);
          removed.push(entry.id);
        }
      };
      return () => undefined;
    }).then(() => removed.forEach(forgetView));
  },
  update(id, view) {
    try { localStorage.setItem(viewKey(id), JSON.stringify(view)); } catch {}
  },
  remove(id) {
    return transaction('readwrite', (projects, recent) => {
      projects.delete(id);
      recent.delete(id);
      return () => undefined;
    }).then(() => forgetView(id));
  },
};
