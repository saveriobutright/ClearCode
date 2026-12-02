export function createSourceProgram(ts, files, parseSvelte) {
  const originals = new Map();
  const paths = new Map();
  const warnings = [];
  const templates = new Map();
  for (const file of files) {
    let virtual = '/' + file.path;
    let code = file.text;
    if (file.path.endsWith('.svelte')) {
      virtual += '.ts';
      try {
        const component = parseSvelte(file.text, { modern: true });
        templates.set(virtual, component.fragment);
        const scripts = [component.instance, component.module].filter(Boolean).sort((a, b) => a.start - b.start);
        let end = 0;
        code = '';
        for (const script of scripts) {
          const { start, end: stop } = script.content;
          code += file.text.slice(end, start).replace(/[^\r\n]/g, ' ') + file.text.slice(start, stop);
          end = stop;
        }
        code += file.text.slice(end).replace(/[^\r\n]/g, ' ') + '\nexport default {} as unknown;';
      } catch {
        warnings.push(file.path);
        code = file.text.replace(/[^\r\n]/g, ' ');
      }
    }
    originals.set(virtual, file);
    paths.set(virtual, code);
  }
  const dirs = new Set(['/']);
  for (const path of paths.keys()) {
    for (let index = path.indexOf('/', 1); index > 0; index = path.indexOf('/', index + 1)) dirs.add(path.slice(0, index));
  }
  const options = {
    allowJs: true, noLib: true, noEmit: true, module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.Preserve, moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const host = {
    getDefaultLibFileName: () => '/lib.d.ts',
    getNewLine: () => '\n',
    writeFile: () => {},
    getCurrentDirectory: () => '/',
    useCaseSensitiveFileNames: () => true,
    getCanonicalFileName: path => path,
    fileExists: path => paths.has(path),
    directoryExists: path => dirs.has(path),
    readFile: path => paths.get(path),
    getSourceFile: (path, target) => paths.has(path) ? ts.createSourceFile(path, paths.get(path), target, true) : undefined,
  };
  function resolve(name, containing) {
    const actual = ts.resolveModuleName(name, containing, options, host).resolvedModule;
    if (actual) return actual;
    const sveltePath = ts.resolveModuleName(name + '.ts', containing, options, host).resolvedModule;
    return sveltePath?.resolvedFileName.endsWith('.svelte.ts') ? sveltePath : undefined;
  }
  host.resolveModuleNames = (names, containing) => names.map(name => resolve(name, containing));
  const program = ts.createProgram([...paths.keys()], options, host);
  return { program, originals, warnings, resolve, templates };
}
