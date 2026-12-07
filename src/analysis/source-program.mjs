export function createSourceProgram(ts, files, parseSvelte, configs = [], cache) {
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
    allowJs: true, allowImportingTsExtensions: true, noLib: true, noEmit: true, module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.Preserve, moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const configOptions = new Map(), packages = new Map();
  for (const { path, text } of configs) {
    const config = ts.parseConfigFileTextToJson(path, text).config;
    if (!config || typeof config !== 'object') continue;
    const directory = '/' + path.slice(0, Math.max(0, path.lastIndexOf('/') + 1));
    if (path.endsWith('package.json') && typeof config.name === 'string') {
      if (packages.has(config.name)) packages.set(config.name, undefined);
      else packages.set(config.name, { directory, config });
    } else if (config.compilerOptions) {
      const { baseUrl, paths: aliases } = config.compilerOptions;
      const converted = ts.convertCompilerOptionsFromJson({ baseUrl: baseUrl ?? '.', paths: aliases }, directory);
      if (!converted.errors.length) configOptions.set(directory, { ...options, ...converted.options });
    }
  }
  const parsed = new Map();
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
    getSourceFile(path, target) {
      if (!paths.has(path)) return;
      const text = paths.get(path);
      const previous = cache?.files?.get(path);
      const source = previous?.text === text ? previous.source : ts.createSourceFile(path, text, target, true);
      parsed.set(path, { text, source });
      return source;
    },
  };
  function resolveWith(name, containing, settings) {
    const check = specifier => ts.resolveModuleName(specifier, containing, settings, host).resolvedModule;
    const result = check(name);
    if (result) return result;
    const svelte = check(name + '.ts');
    return svelte?.resolvedFileName.endsWith('.svelte.ts') ? svelte : undefined;
  }
  function resolve(name, containing) {
    const directory = [...configOptions.keys()].filter(prefix => containing.startsWith(prefix)).sort((a, b) => b.length - a.length)[0];
    const actual = resolveWith(name, containing, configOptions.get(directory) ?? options);
    if (actual) return actual;
    const parts = name.split('/');
    const packageName = parts.splice(0, name.startsWith('@') ? 2 : 1).join('/');
    const workspace = packages.get(packageName);
    if (!workspace) return;
    const subpath = parts.join('/');
    const { config } = workspace;
    const entry = config.exports?.[subpath ? './' + subpath : '.'] ?? (!subpath && config.exports);
    const targets = [typeof entry === 'string' ? entry : entry?.types ?? entry?.import ?? entry?.default,
      ...(subpath ? [subpath, 'src/' + subpath] : [config.types, config.module, config.main, 'src/index', 'index'])];
    for (const target of targets) {
      if (typeof target !== 'string' || target.split('/').includes('..') || target.startsWith('/') || target.includes('\\')) continue;
      const resolved = resolveWith(workspace.directory + target.replace(/^\.\//, ''), containing, options);
      if (resolved) return resolved;
    }
  }
  host.resolveModuleNames = (names, containing) => names.map(name => resolve(name, containing));
  const program = ts.createProgram([...paths.keys()], options, host);
  if (cache) cache.files = parsed;
  return { program, originals, warnings, resolve, templates };
}
