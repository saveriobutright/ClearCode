export function readProjectContext(readme) {
  if (!readme) return;
  const lines = readme.text.split(/\r?\n/);
  let title, summary, section, fence;
  const routes = new Map();
  const captions = new Map();
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    const marker = /^(?:```+|~~~+)/.exec(line)?.[0];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length && line === marker) fence = undefined;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading && !fence) {
      section = heading[2].trim();
      if (heading[1] === '#' && !title) title = section;
    }
    const endpoint = /\b(GET|POST|PUT|PATCH|DELETE)(?:\s*\|\s*|\s+)(\/[\w./:{}-]*)/.exec(line.replaceAll('`', ''));
    if (endpoint) {
      const method = endpoint[1];
      const path = normalizePath(endpoint[2]);
      const key = method + ' ' + path;
      const label = section && section !== title && !/\b(?:api|routes?|endpoints?|usage|examples?)\b/i.test(section) ? section : undefined;
      const reference = { path: readme.path, line: index + 1, label };
      if (!routes.has(key) || (label && !routes.get(key).label)) routes.set(key, reference);
    }
    if (!fence && !heading && !summary && /^[\p{L}\p{N}]/u.test(line) && line.length >= 30 && !/^https?:\/\//i.test(line)) {
      summary = { text: line.slice(0, 360), line: index + 1 };
    }
    if (!fence) {
      for (const [, caption] of line.matchAll(/!\[([^\]]+)\]\([^)]+\)/g)) {
        const key = caption.trim().toLowerCase();
        if (!captions.has(key)) captions.set(key, { path: readme.path, line: index + 1 });
      }
    }
  }
  return { path: readme.path, title, summary, routes, captions };
}

export function normalizePath(path) {
  return path.replace(/\{[\w-]+\}|:[\w-]+/g, ':param').replace(/\/+$/, '') || '/';
}
