export function createHttpClientResolver(ts, checker, symbolFor, importOf) {
  function constantInitializer(declaration) {
    if (declaration && ts.isVariableDeclaration(declaration) && (declaration.parent.flags & ts.NodeFlags.Const)) {
      return declaration.initializer;
    }
  }

  function initializer(expression) {
    const declaration = symbolFor(expression)?.valueDeclaration;
    if (declaration && ts.isExportAssignment(declaration)) return declaration.expression;
    return constantInitializer(declaration);
  }

  function staticString(expression, seen = new Set()) {
    if (!expression || seen.has(expression) || seen.size >= 12) return;
    seen.add(expression);
    if (ts.isStringLiteralLike(expression)) return expression.text;
    if (ts.isParenthesizedExpression(expression)) return staticString(expression.expression, seen);
    return staticString(initializer(expression), seen);
  }

  function readBaseUrl(property) {
    if (ts.isPropertyAssignment(property)) return staticString(property.initializer);
    if (!ts.isShorthandPropertyAssignment(property)) return;
    const binding = checker.getShorthandAssignmentValueSymbol(property);
    const symbol = binding && (binding.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(binding) : binding;
    return staticString(constantInitializer(symbol?.valueDeclaration));
  }

  function resolve(expression, seen = new Set()) {
    if (!expression || seen.has(expression) || seen.size >= 12) return;
    seen.add(expression);
    if (importOf(expression)?.name === 'axios') return { base: '' };
    if (ts.isParenthesizedExpression(expression)) return resolve(expression.expression, seen);
    if (!ts.isCallExpression(expression)) return resolve(initializer(expression), seen);
    const access = expression.expression;
    if (!ts.isPropertyAccessExpression(access) || access.name.text !== 'create' || !resolve(access.expression, seen)) return;
    const [config] = expression.arguments;
    if (!config) return { base: '', configuration: expression };
    if (!ts.isObjectLiteralExpression(config)) return { configuration: expression };
    let base = '';
    for (const property of config.properties) {
      if (ts.isSpreadAssignment(property) || (property.name && ts.isComputedPropertyName(property.name))) {
        base = undefined;
      } else if (property.name?.text === 'baseURL') {
        base = readBaseUrl(property);
      }
    }
    if (base && (!/^(?:https?:\/\/[^/]+|\/)/i.test(base) || /[?#]/.test(base))) base = undefined;
    return { base, configuration: expression };
  }

  return { resolve, staticString, initializer };
}
