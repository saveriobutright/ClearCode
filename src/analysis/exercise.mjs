import { t } from '../i18n.mjs';
const unsupported = () => { throw new Error('Questa istruzione non è supportata dal banco di prova locale.'); };
const binary = new Map([
  ['+', (a, b) => a + b], ['-', (a, b) => a - b], ['*', (a, b) => a * b], ['/', (a, b) => a / b],
  ['%', (a, b) => a % b], ['>=', (a, b) => a >= b], ['>', (a, b) => a > b], ['<=', (a, b) => a <= b],
  ['<', (a, b) => a < b], ['===', (a, b) => a === b], ['!==', (a, b) => a !== b],
]);
const stringMethods = new Set(['trim', 'trimStart', 'trimEnd', 'toLowerCase', 'toUpperCase', 'indexOf', 'includes',
  'startsWith', 'endsWith', 'slice', 'substring', 'charAt', 'normalize', 'split', 'replace']);
const mathMethods = new Set(['min', 'max', 'abs', 'floor', 'ceil', 'round', 'trunc']);
const primitive = value => value === null || ['undefined', 'number', 'string', 'boolean'].includes(typeof value);

export function defaultInputs(types) {
  const values = new Map([['string', 'Testo di esempio'], ['number', 0], ['boolean', false]]);
  return types.map(type => values.get(type));
}

export function runExercise(ts, definition, code, inputs) {
  if (!Array.isArray(inputs) || inputs.length !== definition.names.length) {
    throw new Error('Inserisci un valore per ogni parametro, nell’ordine indicato.');
  }
  if (code.length > 5000 || JSON.stringify(inputs).length > 5000) throw new Error('La prova supera il limite di dimensione.');
  const source = ts.createSourceFile('esercizio.ts', 'function prova(' + definition.names.join(',') + ') {\n' + code + '\n}', ts.ScriptTarget.Latest, true);
  const [decl] = source.statements;
  if (source.parseDiagnostics.length || source.statements.length !== 1 || !ts.isFunctionDeclaration(decl) || !decl.body) {
    throw new Error('Il corpo della funzione contiene un errore di sintassi.');
  }
  let budget = 1500;
  const branches = [];
  const check = () => { if (--budget <= 0) throw new Error('La prova ha raggiunto il limite di passaggi.'); };
  function bounded(value) {
    if (typeof value === 'string' && value.length > 20000) throw new Error('Il risultato intermedio è troppo grande.');
    return value;
  }
  function runFunction(node, scope, args) {
    const local = new Map(scope);
    node.parameters.forEach((param, index) => {
      if (!ts.isIdentifier(param.name) || param.initializer || param.dotDotDotToken) unsupported();
      local.set(param.name.text, args[index]);
    });
    return ts.isBlock(node.body) ? statements(node.body.statements, local)?.value : evaluate(node.body, local);
  }
  function statements(list, scope) {
    for (const current of list) {
      const result = statement(current, scope);
      if (result) return result;
    }
  }
  function statement(node, scope) {
    check();
    if (ts.isReturnStatement(node)) return { value: node.expression ? evaluate(node.expression, scope) : undefined };
    if (ts.isVariableStatement(node)) {
      if (!(node.declarationList.flags & ts.NodeFlags.Const)) return unsupported();
      for (const variable of node.declarationList.declarations) {
        if (!ts.isIdentifier(variable.name) || !variable.initializer) return unsupported();
        scope.set(variable.name.text, evaluate(variable.initializer, scope));
      }
      return;
    }
    if (ts.isBlock(node)) return statements(node.statements, new Map(scope));
    if (ts.isIfStatement(node)) {
      const passed = Boolean(evaluate(node.expression, scope));
      branches.push({ condition: node.expression.getText(source), passed });
      const branch = passed ? node.thenStatement : node.elseStatement;
      return branch ? statement(branch, scope) : undefined;
    }
    return unsupported();
  }
  function evaluate(node, scope) {
    check();
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isIdentifier(node) && scope.has(node.text)) return scope.get(node.text);
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) return evaluate(node.expression, scope);
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      const closure = { callable: node, scope };
      closures.add(closure);
      return closure;
    }
    if (ts.isConditionalExpression(node)) return evaluate(evaluate(node.condition, scope) ? node.whenTrue : node.whenFalse, scope);
    if (ts.isPrefixUnaryExpression(node)) {
      const val = evaluate(node.operand, scope);
      if (node.operator === ts.SyntaxKind.ExclamationToken) return !val;
      if (node.operator === ts.SyntaxKind.MinusToken && typeof val === 'number') return -val;
    }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.getText(source);
      const left = evaluate(node.left, scope);
      if (op === '&&') return left && evaluate(node.right, scope);
      if (op === '||') return left || evaluate(node.right, scope);
      if (op === '??') return left ?? evaluate(node.right, scope);
      const right = evaluate(node.right, scope);
      if (binary.has(op) && primitive(left) && primitive(right)) return bounded(binary.get(op)(left, right));
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(item => evaluate(item, scope));
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'length') {
      const value = evaluate(node.expression, scope);
      if (typeof value === 'string' || Array.isArray(value)) return value.length;
    }
    if (ts.isElementAccessExpression(node)) {
      const value = evaluate(node.expression, scope);
      const index = evaluate(node.argumentExpression, scope);
      if ((typeof value === 'string' || Array.isArray(value)) && Number.isInteger(index) && index >= 0) return value[index];
    }
    if (ts.isCallExpression(node) && !node.questionDotToken) return call(node, scope);
    return unsupported();
  }

  function call(node, scope) {
    const target = node.expression;
    if (ts.isIdentifier(target) && scope.has(target.text)) {
      const safe = scope.get(target.text);
      if (safe && closures.has(safe)) return runFunction(safe.callable, safe.scope, node.arguments.map(arg => evaluate(arg, scope)));
      return unsupported();
    }
    if (!ts.isPropertyAccessExpression(target) || target.questionDotToken) return unsupported();
    const name = target.name.text;
    if (ts.isIdentifier(target.expression) && target.expression.text === 'Math' && !scope.has('Math') && mathMethods.has(name)) {
      const args = node.arguments.map(arg => evaluate(arg, scope));
      if (args.every(arg => typeof arg === 'number')) return Math[name](...args);
      return unsupported();
    }
    const value = evaluate(target.expression, scope);
    const args = node.arguments.map((arg, index) => {
      if (name === 'replace' && index === 0 && arg.getText(source) === '/\\s+/gu') return /\s+/gu;
      const result = evaluate(arg, scope);
      return primitive(result) ? result : unsupported();
    });
    if (name === 'indexOf' && Array.isArray(value)) return value.indexOf(...args);
    if (typeof value !== 'string' || !(stringMethods.has(name) || name === 'toLocaleLowerCase' || name === 'toLocaleUpperCase')) return unsupported();
    return bounded(String.prototype[name].call(value, ...args));
  }

  const closures = new WeakSet();
  const result = runFunction(decl, new Map(), inputs);
  if (result && closures.has(result)) return unsupported();
  return { result, branches };
}

export function analyzeComparison(ts, code, values) {
  const file = ts.createSourceFile('prova.ts', code, ts.ScriptTarget.Latest, true);
  const [statement] = file.statements;
  const expr = statement?.expression;
  const check = new Map([
    ['>=', (left, right) => left >= right], ['>', (left, right) => left > right],
    ['<=', (left, right) => left <= right], ['<', (left, right) => left < right],
    ['===', (left, right) => left === right], ['!==', (left, right) => left !== right],
  ]);
  if (file.parseDiagnostics.length || file.statements.length !== 1 || !ts.isReturnStatement(statement)
      || !expr || !ts.isBinaryExpression(expr)) throw new Error('Scrivi un confronto nella forma: return disponibili >= richiesti;');
  const operator = expr.operatorToken.getText(file);
  if (!check.has(operator)) throw new Error(t('Usa uno di questi confronti: >=, >, <=, <, ===, !==.'));
  function number(ast) {
    if (ts.isNumericLiteral(ast) && Number.isFinite(Number(ast.text))) return Number(ast.text);
    if (ts.isIdentifier(ast) && Object.hasOwn(values, ast.text) && Number.isFinite(values[ast.text])) return values[ast.text];
    throw new Error('Usa richiesti, disponibili oppure un numero in ciascun lato del confronto.');
  }
  const left = number(expr.left);
  const right = number(expr.right);
  return { condition: left + ' ' + operator + ' ' + right, accepted: check.get(operator)(left, right) };
}

export function formatResult(value) {
  let remaining = 120;
  function stringify(item) {
    if (--remaining < 0) throw new Error('Il risultato è troppo grande da visualizzare.');
    if (Array.isArray(item)) return '[' + item.map(stringify).join(', ') + ']';
    if (item !== null && typeof item === 'object') throw new Error('Il risultato non è un valore visualizzabile.');
    if (typeof item === 'number' && !Number.isFinite(item)) return String(item);
    if (Object.is(item, -0)) return '-0';
    return JSON.stringify(item) ?? 'undefined';
  }
  return stringify(value);
}
