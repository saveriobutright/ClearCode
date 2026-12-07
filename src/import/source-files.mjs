export function isSource(path) {
  return /\.(?:[cm]?[jt]s|[jt]sx|svelte)$/i.test(path) && !/\.(?:d\.[cm]?ts|min\.[cm]?js)$/i.test(path)
    && !path.split('/').some(part => part.startsWith('.') || ['node_modules', 'dist', 'build', 'coverage', 'vendor', 'target'].includes(part));
}


export function isProjectReadme(path) {
  return /^readme\.(?:md|markdown|txt)$/i.test(path);
}

export const readmeByteLimit = 64_000;

export function isProjectConfig(path) {
  const parts = path.split('/');
  return /^(?:tsconfig|jsconfig|package)\.json$/i.test(parts.at(-1))
    && !parts.some(part => part.startsWith('.') || ['node_modules', 'dist', 'build', 'vendor', 'coverage', 'target'].includes(part));
}

export function selectProjectConfigs(files, pathOf = file => file.path) {
  return files.filter(file => file.size <= readmeByteLimit && isProjectConfig(pathOf(file)))
    .sort((a, b) => pathOf(a).split('/').length - pathOf(b).split('/').length).slice(0, 40);
}

export function withinSourceLimits(files) {
  const selected = [];
  let bytes = 0;
  for (const file of files) {
    if (file.size > 300_000 || selected.length >= 250 || bytes + file.size > 5_000_000) continue;
    selected.push(file);
    bytes += file.size;
  }
  return selected;
}
