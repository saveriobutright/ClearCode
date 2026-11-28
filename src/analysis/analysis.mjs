import { describeFunction, isTestPath, roleFor } from './teaching.mjs';
import { interactionFromCall } from './operations.mjs';
import { createSourceProgram } from './source-program.mjs';

export function analyze(ts, files, { parseSvelte, semanticAreas = false } = {}) {
  const { program, originals, warnings, resolve } = createSourceProgram(ts, files, parseSvelte);
  const checker = program.getTypeChecker();
  const byDeclaration = new Map();
  const byFile = new Map();
  const calls = [];
  const imports = [];
  const interactions = [];
  const nodes = [];
  const root = { name: 'Progetto', kind: 'root', children: [] };
  nodes.push(root);
  function add(node) {
    nodes.push(node);
    node.parent.children.push(node);
    return node;
  }
  const groups = new Map();
  function groupFor(path) {
    const parts = path.split('/');
    const filename = parts.pop();
    const folders = parts[0] === 'src' ? parts.slice(1) : parts;
    const raw = folders[0] ?? 'Radice';
    const demoLabel = new Map([['interfaccia', 'Interfaccia'], ['servizi', 'Servizi'], ['dati', 'Dati']]);
    const [key, label, summary, support] = semanticAreas
      ? roleFor(path, folders) : [raw, demoLabel.get(raw) ?? raw];
    if (!groups.has(key)) groups.set(key, add({ kind: 'area', name: key, parent: root, children: [], label, summary, support }));
    return { group: groups.get(key), filename };
  }
  const unresolved = [];
  for (const file of program.getSourceFiles()) {
    const original = originals.get(file.fileName);
    if (!original) continue;
    const { path, text } = original;
    const { group, filename } = groupFor(path);
    const location = pos => file.getLineAndCharacterOfPosition(pos).line + 1;
    const fileNode = add({ name: filename, kind: 'file', path, start: 1, end: text.split(/\r\n|[\r\n]/).length,
      parent: group, children: [] });
    byFile.set(file.fileName, fileNode);
    function recordImport(module, kind) {
      if (!module || !ts.isStringLiteralLike(module)) return;
      const name = module.text;
      imports.push({ from: fileNode, target: resolve(name, file.fileName)?.resolvedFileName,
        name, line: location(module.getStart(file)), kind });
    }
    function walk(ast, parent) {
      const container = ts.isClassDeclaration(ast) || ts.isClassExpression(ast);
      const callable = ts.isFunctionLike(ast) && ast.body;
      if (container || callable) {
        const owner = ast.parent;
        const assigned = (ts.isVariableDeclaration(owner) || ts.isPropertyAssignment(owner) || ts.isPropertyDeclaration(owner)) && owner.initializer === ast;
        const callback = ts.isCallExpression(owner) && owner.arguments.includes(ast);
        const callName = callback ? owner.expression.getText(file) : '';
        const title = callback && isTestPath(path) && /(?:^|\.)(?:it|test|describe|suite)(?:\.(?:only|skip|todo))?$/.test(callName)
          && owner.arguments[0] && ts.isStringLiteralLike(owner.arguments[0]) ? owner.arguments[0].text : undefined;
        const start = location(ast.getStart(file));
        const fallback = callback ? 'Callback di ' + callName + ' · riga ' + start
          : ts.isConstructorDeclaration(ast) ? 'constructor' : 'Funzione locale · riga ' + start;
        const name = ast.name?.getText(file) ?? (assigned ? owner.name.getText(file) : title ?? fallback);
        const publicNode = assigned && ts.isVariableDeclaration(owner) ? owner.parent.parent : ast;
        const publicName = publicNode.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
        const description = callable ? describeFunction(ts, ast, title) : { summary: 'Raggruppa i membri della classe.' };
        parent = add({ name, kind: container ? 'class' : 'function', path, start, end: location(ast.end), parent,
          children: [], public: publicName, test: title, returnsValue: Boolean(callable && hasReturnValue(ts, ast.body)),
          fields: callable ? readRequestFields(ts, ast) : [], ...description });
        if (callable && !callback && ast.parameters.every(parameter => ts.isIdentifier(parameter.name) && !parameter.initializer && !parameter.dotDotDotToken)
            && !ast.asteriskToken && !ast.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword)) {
          const body = ast.body.getText(file);
          parent.exercise = {
            names: ast.parameters.map(parameter => parameter.name.getText(file)),
            types: ast.parameters.map(parameter => parameter.type?.getText(file)),
            code: ts.isBlock(ast.body) ? body.slice(1, -1).trim() : 'return ' + body + ';',
          };
        }
        byDeclaration.set(ast, parent);
        if (assigned) byDeclaration.set(owner, parent);
      }
      if (ts.isImportDeclaration(ast) || ts.isExportDeclaration(ast)) {
        recordImport(ast.moduleSpecifier, ast.importClause?.isTypeOnly || ast.isTypeOnly ? 'type' : 'import');
      }
      if (ts.isCallExpression(ast) || ts.isNewExpression(ast)) {
        if (ast.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(ast.expression) && ast.expression.text === 'require')) {
          recordImport(ast.arguments?.[0], 'import');
        } else unresolved.push({ ast, from: parent, file });
      }
      ts.forEachChild(ast, child => walk(child, parent));
    }
    walk(file, fileNode);
  }
  for (const reference of imports) reference.to = byFile.get(reference.target);
  function symbolFor(expression) {
    const symbol = checker.getSymbolAtLocation(expression);
    return symbol && (symbol.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(symbol) : symbol;
  }
  function targetOf(expression) {
    return byDeclaration.get(expression) ?? symbolFor(expression)?.declarations?.map(node => byDeclaration.get(node)).find(Boolean);
  }
  for (const { ast, from, file } of unresolved) {
    const declaration = checker.getResolvedSignature(ast)?.getDeclaration();
    const to = byDeclaration.get(declaration) ?? targetOf(ast.expression);
    const line = file.getLineAndCharacterOfPosition(ast.expression.getStart(file)).line + 1;
    function importOf(expression) {
      if (!ts.isIdentifier(expression)) return;
      const binding = checker.getSymbolAtLocation(expression)?.declarations?.[0];
      for (let owner = binding; owner; owner = owner.parent) {
        let specifier;
        if (ts.isImportDeclaration(owner)) specifier = owner.moduleSpecifier;
        else if (ts.isVariableDeclaration(owner) && owner.initializer && ts.isCallExpression(owner.initializer)
            && owner.initializer.expression.getText(file) === 'require') specifier = owner.initializer.arguments[0];
        if (specifier && ts.isStringLiteralLike(specifier)) {
          const name = specifier.text;
          return { name, to: byFile.get(resolve(name, file.fileName)?.resolvedFileName) };
        }
      }
    }
    const receiver = ts.isPropertyAccessExpression(ast.expression) ? importOf(ast.expression.expression) : undefined;
    let outermost = ast;
    while (ts.isAwaitExpression(outermost.parent) || ts.isParenthesizedExpression(outermost.parent)) outermost = outermost.parent;
    const call = { from, to, line, name: ast.expression.getText(file), receiverFile: receiver?.to,
      module: importOf(ast.expression)?.name ?? receiver?.name, usedValue: !ts.isExpressionStatement(outermost.parent),
      inputs: ast.arguments?.map(value => value.getText(file)).join(', ').replace(/\s+/g, ' ').slice(0, 100) };
    const event = interactionFromCall(ts, ast, from, line, targetOf, importOf);
    if (event) interactions.push(event);
    calls.push(call);
    if (!to || !from.test || !ast.arguments) continue;
    const outer = ast.parent;
    if (!ts.isCallExpression(outer) || outer.arguments[0] !== ast || !ts.isPropertyAccessExpression(outer.expression)
        || !['equal', 'strictEqual', 'deepEqual', 'deepStrictEqual'].includes(outer.expression.name.text)
        || outer.arguments.length < 2) continue;
    const assertionBinding = checker.getSymbolAtLocation(outer.expression.expression)?.declarations?.[0];
    if (!assertionBinding || !ts.isImportClause(assertionBinding) || !['node:assert', 'node:assert/strict', 'assert', 'assert/strict'].includes(assertionBinding.parent.moduleSpecifier.text)) continue;
    const args = ast.arguments.map(value => literal(ts, value));
    const expected = literal(ts, outer.arguments[1]);
    if (args.every(item => item.ok) && expected.ok) {
      call.example = { title: from.test, inputs: args.map(item => item.value), expected: expected.value, from, line: call.line };
    }
  }
  return { root, nodes, calls, imports, warnings, interactions, files: new Map(files.map(file => [file.path, file.text])) };
}

function readRequestFields(ts, fn) {
  const name = fn.parameters[0]?.name;
  if (!name || !ts.isIdentifier(name) || !/^(req|request)$/.test(name.text)) return [];
  const fields = new Set();
  function visit(node) {
    if (ts.isFunctionLike(node)) return;
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name)
        && node.initializer && ts.isPropertyAccessExpression(node.initializer)
        && node.initializer.expression.getText() === name.text && ['body', 'query', 'params'].includes(node.initializer.name.text)) {
      for (const binding of node.name.elements) {
        const field = binding.propertyName ?? binding.name;
        if (!binding.dotDotDotToken && ts.isIdentifier(field)) fields.add(node.initializer.name.text + '.' + field.text);
      }
    }
    if (ts.isPropertyAccessExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const base = node.expression;
      if (ts.isIdentifier(base.expression) && base.expression.text === name.text && ['body', 'query', 'params'].includes(base.name.text)) {
        fields.add(base.name.text + '.' + node.name.text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(fn.body);
  return [...fields].slice(0, 20);
}

function hasReturnValue(ts, body) {
  if (!ts.isBlock(body)) return true;
  function visit(node) {
    if (ts.isFunctionLike(node)) return false;
    return (ts.isReturnStatement(node) && Boolean(node.expression)) || Boolean(ts.forEachChild(node, child => visit(child) ? true : undefined));
  }
  return visit(body);
}

function literal(ts, value) {
  if (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)) return { ok: true,
    value: ts.isNumericLiteral(value) ? Number(value.text) : value.text };
  if (value.kind === ts.SyntaxKind.TrueKeyword) return { ok: true, value: true };
  if (value.kind === ts.SyntaxKind.FalseKeyword) return { ok: true, value: false };
  if (value.kind === ts.SyntaxKind.NullKeyword) return { ok: true, value: null };
  if (ts.isArrayLiteralExpression(value)) {
    const elements = value.elements.map(item => literal(ts, item));
    if (elements.every(item => item.ok)) return { ok: true, value: elements.map(item => item.value) };
  }
  return { ok: false };
}
