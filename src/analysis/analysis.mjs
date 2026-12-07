import { describeFunction, inferBehavior, isTestPath, roleFor } from './teaching.mjs';
import { conditionsAt, interactionFromCall } from './operations.mjs';
import { createSourceProgram } from './source-program.mjs';
import { readProjectContext } from './readme.mjs';
import { createHttpClientResolver } from './http-client.mjs';

export function analyze(ts, files, { parseSvelte, semanticAreas = false, readme, configs, cache, onProgress = () => {} } = {}) {
  onProgress(15);
  const { program, originals, warnings, resolve, templates } = createSourceProgram(ts, files, parseSvelte, configs, cache);
  onProgress(40);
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
  const jsxEvents = [];
  const jsxUses = [];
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
      if (!module) return;
      for (const name of importCandidates(ts, module)) {
        imports.push({ from: fileNode, target: resolve(name, file.fileName)?.resolvedFileName,
          name, line: location(module.getStart(file)), kind });
      }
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
        const jsxAttribute = ts.isJsxExpression(owner) && ts.isJsxAttribute(owner.parent) ? owner.parent : undefined;
        const callbackName = callback && ts.isPropertyAccessExpression(owner.expression) && ts.isCallExpression(owner.expression.expression)
          ? owner.expression.name.text : callName;
        const fallback = jsxAttribute ? 'Gestore ' + jsxAttribute.name.getText(file)
          : callback ? 'Callback di ' + callbackName + ' · riga ' + start
          : ts.isConstructorDeclaration(ast) ? 'constructor' : 'Funzione locale · riga ' + start;
        const name = ast.name?.getText(file) ?? (assigned ? owner.name.getText(file) : title ?? fallback);
        const publicNode = assigned && ts.isVariableDeclaration(owner) ? owner.parent.parent : ast;
        const publicName = publicNode.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
        const description = callable ? describeFunction(ts, ast, title) : { summary: 'Raggruppa i membri della classe.' };
        parent = add({ name, kind: container ? 'class' : 'function', path, start, end: location(ast.end), parent,
          offset: ast.getStart(file), endOffset: ast.end,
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
      if ((ts.isReturnStatement(ast) || ts.isThrowStatement(ast)) && parent.kind === 'function') {
        parent.exits ??= [];
        parent.exits.push({ line: location(ast.getStart(file)), conditions: conditionsAt(ts, ast),
          action: ast.getText(file).replace(/\s+/g, ' ').slice(0, 170) });
      }
      if (parent.kind === 'function' && ts.isSwitchStatement(ast) && ts.isPropertyAccessExpression(ast.expression)
          && ts.isIdentifier(ast.expression.expression)) {
        parent.dispatches ??= [];
        parent.dispatches.push({
          binding: ast.expression.expression.text,
          cases: ast.caseBlock.clauses.filter(clause => ts.isCaseClause(clause) && ts.isStringLiteralLike(clause.expression))
            .map(clause => clause.expression.text),
        });
      }
      if (parent.kind === 'function' && ts.isBinaryExpression(ast)) {
        const { left, operatorToken, right } = ast;
        if (operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(left)) {
          const value = ts.isArrayLiteralExpression(right) && right.elements.length === 0 ? 'empty-list'
            : right.kind === ts.SyntaxKind.NullKeyword ? 'null'
              : ts.isBinaryExpression(right) && right.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
                && ts.isStringLiteralLike(right.right) ? right.right.text : undefined;
          if (value !== undefined) {
            parent.stateWrites ??= [];
            parent.stateWrites.push({ name: left.text, value, line: location(ast.getStart(file)), conditions: conditionsAt(ts, ast) });
          }
        } else if (operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
            && ts.isPropertyAccessExpression(left) && ts.isPropertyAccessExpression(right)
            && left.name.text === 'size' && right.name.text === 'size') {
          parent.comparesSizes = true;
        }
      }
      if (ts.isJsxAttribute(ast) && /^on[A-Z]/.test(ast.name.getText(file)) && ast.initializer && ts.isJsxExpression(ast.initializer)
          && ast.initializer.expression) {
        const element = ast.parent.parent;
        const caption = element.parent && ts.isJsxElement(element.parent) && element.parent.children.every(ts.isJsxText)
          ? element.parent.children.map(child => child.text).join(' ').trim().replace(/\s+/g, ' ') : '';
        const label = ast.parent.properties.find(property => ts.isJsxAttribute(property) && property.name.getText(file) === 'aria-label');
        const control = label?.initializer && ts.isStringLiteral(label.initializer) ? label.initializer.text : caption;
        jsxEvents.push({ from: parent, handler: ast.initializer.expression, name: ast.name.getText(file),
          control: control.length <= 60 ? control : '', line: location(ast.getStart(file)) });
      }
      if (ts.isJsxOpeningElement(ast) || ts.isJsxSelfClosingElement(ast)) {
        const tag = ast.tagName.getText(file);
        fileNode.ui = true;
        if (parent.kind === 'function') parent.ui = true;
        if (/^(?:button|form|input|dialog|table|nav)$/.test(tag)) {
          fileNode.uiElements ??= [];
          if (!fileNode.uiElements.includes(tag)) fileNode.uiElements.push(tag);
        }
        if (/^[A-Z]/.test(tag)) jsxUses.push({ from: parent, tag: ast.tagName, line: location(ast.getStart(file)) });
      }
      if (ts.isJsxElement(ast) && ast.openingElement.tagName.getText(file) === 'h1' && parent.kind === 'function'
          && !parent.screenTitle && ast.children.length === 1 && ts.isJsxText(ast.children[0])) {
        const title = ast.children[0].text.trim().replace(/\s+/g, ' ');
        if (title && title.length <= 100) parent.screenTitle = title;
      }
      if (ts.isCallExpression(ast) || ts.isNewExpression(ast)) {
        if (ast.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(ast.expression) && ast.expression.text === 'require')) {
          recordImport(ast.arguments?.[0], 'dynamic');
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
  function targetOf(expression, seen = new Set()) {
    if (!expression || seen.has(expression) || seen.size >= 12) return;
    seen.add(expression);
    while (ts.isParenthesizedExpression(expression)) expression = expression.expression;
    return byDeclaration.get(expression) ?? symbolFor(expression)?.declarations?.map(node => byDeclaration.get(node)).find(Boolean)
      ?? targetOf(http.initializer(expression), seen);
  }
  function importOf(expression) {
    if (!ts.isIdentifier(expression)) return;
    const binding = checker.getSymbolAtLocation(expression)?.declarations?.[0];
    for (let owner = binding; owner; owner = owner.parent) {
      let specifier;
      if (ts.isImportDeclaration(owner)) specifier = owner.moduleSpecifier;
      else if (ts.isVariableDeclaration(owner) && owner.initializer && ts.isCallExpression(owner.initializer)
          && owner.initializer.expression.getText() === 'require') specifier = owner.initializer.arguments[0];
      if (specifier && ts.isStringLiteralLike(specifier)) {
        const name = specifier.text;
        return { name, to: byFile.get(resolve(name, specifier.getSourceFile().fileName)?.resolvedFileName) };
      }
    }
  }
  const http = createHttpClientResolver(ts, checker, symbolFor, importOf);
  const instances = new Map();
  for (const [path, fragment] of templates) {
    const source = program.getSourceFile(path);
    const from = byFile.get(path);
    from.ui = true;
    const importedComponents = new Map(source.statements.filter(ts.isImportDeclaration)
      .filter(statement => statement.importClause?.name && ts.isStringLiteralLike(statement.moduleSpecifier))
      .map(statement => [statement.importClause.name.text, byFile.get(resolve(statement.moduleSpecifier.text, path)?.resolvedFileName)]));
    const bindings = new Map();
    instances.set(path, bindings);
    function visitTemplate(node, label = '') {
      if (!node) return;
      const line = Number.isInteger(node.start) ? source.getLineAndCharacterOfPosition(node.start).line + 1 : 1;
      const to = node.type === 'Component' && importedComponents.get(node.name);
      if (to) {
        interactions.push({ kind: 'render', from, to, line });
        const binding = node.attributes?.find(attribute => attribute.type === 'BindDirective' && attribute.name === 'this');
        if (binding?.expression?.type === 'Identifier') {
          const name = binding.expression.name;
          bindings.set(name, !bindings.has(name) || bindings.get(name) === to ? to : undefined);
        }
      }
      if (node.type === 'RegularElement') {
        const caption = node.fragment?.nodes.filter(child => child.type === 'Text').map(child => child.data).join(' ').trim();
        if (caption && /^h[1-3]$/.test(node.name) && !from.screenTitle) from.screenTitle = caption;
        if (node.name === 'label' && caption) label = caption;
        for (const attribute of node.attributes ?? []) {
          const event = attribute.type === 'OnDirective' ? attribute.name : /^on(?:click|submit|change|input)$/.test(attribute.name ?? '') ? attribute.name : undefined;
          const expression = attribute.expression ?? attribute.value?.expression;
          const to = event && expression?.type === 'Identifier' && from.children.find(child => child.name === expression.name);
          if (to) interactions.push({ kind: 'trigger', from, to, name: event, line, control: (caption || label).slice(0, 60) });
        }
      }
      for (const child of node.nodes ?? []) visitTemplate(child, label);
      for (const key of ['fragment', 'consequent', 'alternate', 'body', 'fallback', 'pending', 'then', 'catch']) visitTemplate(node[key], label);
    }
    visitTemplate(fragment);
  }
  function linkedCall(expression, file) {
    const binding = symbolFor(expression)?.valueDeclaration;
    if (binding && ts.isBindingElement(binding) && ts.isObjectBindingPattern(binding.parent)) {
      const declaration = binding.parent.parent;
      let initializer = ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
      if (initializer && ts.isAwaitExpression(initializer)) initializer = initializer.expression;
      const specifier = initializer && ts.isCallExpression(initializer) && initializer.expression.kind === ts.SyntaxKind.ImportKeyword && initializer.arguments[0];
      if (specifier && ts.isStringLiteralLike(specifier)) {
        const target = byFile.get(resolve(specifier.text, file.fileName)?.resolvedFileName);
        const name = binding.propertyName ?? binding.name;
        return target?.children.find(node => node.public && node.name === name.getText());
      }
    }
    if (!ts.isPropertyAccessExpression(expression) || !ts.isIdentifier(expression.expression)) return;
    const receiver = symbolFor(expression.expression)?.valueDeclaration;
    if (!receiver || !ts.isVariableDeclaration(receiver) || receiver.parent.parent.parent !== file) return;
    return instances.get(file.fileName)?.get(expression.expression.text)?.children.find(node => node.public && node.name === expression.name.text);
  }
  function hookOf(expression) {
    if (!ts.isIdentifier(expression)) return;
    const binding = symbolFor(expression)?.valueDeclaration;
    const pattern = binding && ts.isBindingElement(binding) ? binding.parent : undefined;
    const declaration = pattern?.parent ?? binding;
    const initializer = declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined;
    const hook = initializer && ts.isCallExpression(initializer) ? initializer.expression : undefined;
    if (!hook) return;
    const imported = importOf(hook);
    if (imported?.name === 'react' && hook.getText() === 'useState' && pattern && ts.isArrayBindingPattern(pattern)
        && pattern.elements[1] === binding && ts.isBindingElement(pattern.elements[0])) {
      return { kind: 'state', state: pattern.elements[0].name.getText() };
    }
    if (imported?.name === 'react-router-dom' && hook.getText() === 'useNavigate') return { kind: 'navigation' };
    if (imported?.name === 'notistack' && hook.getText() === 'useSnackbar' && binding.name.getText() === 'enqueueSnackbar') {
      return { kind: 'notification' };
    }
  }
  function payloadFields(expression) {
    const seen = new Set();
    while (expression && !ts.isObjectLiteralExpression(expression) && !seen.has(expression) && seen.size < 8) {
      seen.add(expression);
      expression = http.initializer(expression);
    }
    if (!expression || !ts.isObjectLiteralExpression(expression)) return [];
    return expression.properties
      .filter(property => ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property))
      .map(property => property.name.text).filter(name => typeof name === 'string').slice(0, 8);
  }
  for (const { from, handler, name, control, line } of jsxEvents) {
    const to = targetOf(handler);
    if (to) interactions.push({ kind: 'trigger', from, to, name, control, line });
  }
  for (const { from, tag, line } of jsxUses) {
    const to = targetOf(tag) ?? importOf(tag)?.to;
    if (to && from !== to) interactions.push({ kind: 'render', from, to, line });
  }
  function promiseFlow(ast, file) {
    const continuations = [];
    let expression = ast;
    while (expression.parent) {
      const access = expression.parent;
      if (ts.isParenthesizedExpression(access) || ts.isAwaitExpression(access)) {
        expression = access;
        continue;
      }
      if (!ts.isPropertyAccessExpression(access) || access.expression !== expression
          || !['then', 'catch', 'finally'].includes(access.name.text)
          || !ts.isCallExpression(access.parent) || access.parent.expression !== access) break;
      expression = access.parent;
      for (const [index, argument] of expression.arguments.slice(0, access.name.text === 'then' ? 2 : 1).entries()) {
        const handler = targetOf(argument);
        if (handler) continuations.push({ handler, kind: access.name.text === 'then' && index === 1 ? 'catch' : access.name.text,
          line: file.getLineAndCharacterOfPosition(access.name.getStart(file)).line + 1 });
      }
    }
    const parent = expression.parent;
    return { continuations, forwards: Boolean(parent && (ts.isReturnStatement(parent) || (ts.isArrowFunction(parent) && parent.body === expression))) };
  }
  for (const { ast, from, file } of unresolved) {
    const declaration = checker.getResolvedSignature(ast)?.getDeclaration();
    const to = byDeclaration.get(declaration) ?? targetOf(ast.expression) ?? linkedCall(ast.expression, file);
    const line = file.getLineAndCharacterOfPosition(ast.expression.getStart(file)).line + 1;
    const member = ts.isPropertyAccessExpression(ast.expression) ? ast.expression : undefined;
    const receiver = member && importOf(member.expression);
    const model = member && http.initializer(member.expression);
    let storageMethod;
    if (model && ts.isCallExpression(model)) {
      const factory = model.expression;
      if ((ts.isPropertyAccessExpression(factory) && factory.name.text === 'model' && importOf(factory.expression)?.name === 'mongoose')
          || (ts.isIdentifier(factory) && factory.text === 'model' && importOf(factory)?.name === 'mongoose')) {
        storageMethod = member.name.text;
      }
    }
    let outermost = ast;
    while (ts.isAwaitExpression(outermost.parent) || ts.isParenthesizedExpression(outermost.parent)) outermost = outermost.parent;
    const call = { from, to, line, name: ast.expression.getText(file), receiverFile: receiver?.to, storageMethod, conditions: conditionsAt(ts, ast),
      module: importOf(ast.expression)?.name ?? receiver?.name, usedValue: !ts.isExpressionStatement(outermost.parent),
      inputs: ast.arguments?.map(value => value.getText(file)).join(', ').replace(/\s+/g, ' ').slice(0, 100),
      resultBinding: ts.isVariableDeclaration(outermost.parent) && outermost.parent.initializer === outermost
        && ts.isIdentifier(outermost.parent.name) ? outermost.parent.name.text : undefined };
    const hook = hookOf(ast.expression);
    const argument = ast.arguments?.[0];
    call.literalArgument = argument && ts.isStringLiteralLike(argument) ? argument.text : undefined;
    const negation = outermost.parent;
    if (ts.isPrefixUnaryExpression(negation) && negation.operator === ts.SyntaxKind.ExclamationToken
        && ts.isIfStatement(negation.parent) && negation.parent.expression === negation
        && ts.isBreakStatement(negation.parent.thenStatement)) {
      call.breaksOnFalsy = true;
    }
    if (call.module === 'svelte' && call.name === 'mount' && argument) {
      const target = importOf(argument)?.to;
      if (target) interactions.push({ kind: 'render', from, to: target, line, mount: true });
    }
    if (hook?.kind === 'state' && argument && /load|pending|busy/i.test(hook.state)) {
      if (argument.kind === ts.SyntaxKind.TrueKeyword || argument.kind === ts.SyntaxKind.FalseKeyword) {
        call.effect = { kind: 'loading', active: argument.kind === ts.SyntaxKind.TrueKeyword };
      }
    } else if (hook?.kind === 'notification') {
      const options = ast.arguments?.[1];
      const variant = options && ts.isObjectLiteralExpression(options) && options.properties.find(property =>
        ts.isPropertyAssignment(property) && property.name.text === 'variant');
      call.effect = { kind: 'notification', variant: variant ? http.staticString(variant.initializer) : undefined };
    } else if (hook?.kind === 'navigation' && argument) {
      call.effect = { kind: 'navigation', home: http.staticString(argument) === '/' };
    }
    const event = interactionFromCall(ts, ast, from, line, targetOf, importOf, http);
    if (to || event?.kind === 'client') call.promise = promiseFlow(ast, file);
    if (event) {
      if (event.kind === 'client') {
        if (member) event.line = file.getLineAndCharacterOfPosition(member.name.getStart(file)).line + 1;
        if (event.transport === 'axios' && /^(post|put|patch)$/.test(event.method)) event.payloadFields = payloadFields(ast.arguments[1]);
        if (event.configuration) {
          const configFile = event.configuration.getSourceFile();
          event.configuration = { node: byFile.get(configFile.fileName),
            line: configFile.getLineAndCharacterOfPosition(event.configuration.getStart(configFile)).line + 1 };
        }
        event.promise = call.promise;
      }
      interactions.push(event);
    }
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
  onProgress(90);
  inferBehavior(nodes, calls, interactions, imports);
  return { root, nodes, calls, imports, warnings, interactions, context: readProjectContext(readme),
    files: new Map(files.map(file => [file.path, file.text])) };
}

function importCandidates(ts, node, depth = 0) {
  if (depth > 8) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node)) return importCandidates(ts, node.expression, depth + 1);
  if (ts.isConditionalExpression(node)) {
    const yes = importCandidates(ts, node.whenTrue, depth + 1), no = importCandidates(ts, node.whenFalse, depth + 1);
    return yes.length && no.length ? [...new Set([...yes, ...no])].slice(0, 32) : [];
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce((prefixes, span) => {
      const suffixes = importCandidates(ts, span.expression, depth + 1);
      return prefixes.flatMap(prefix => suffixes.map(suffix => prefix + suffix + span.literal.text)).slice(0, 32);
    }, [node.head.text]);
  }
  return [];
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
