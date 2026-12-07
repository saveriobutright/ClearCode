# Contributing to ClearCode

Start with the [local setup](README.md#quick-start) and check the [analyzer’s current scope](README.md#current-limitations). The interface is available in Italian and English.

## Report a problem

Open the [bug report form](https://github.com/saveriobutright/ClearCode/issues/new?template=bug.yml) and include:

- The ClearCode version or commit and your browser, OS, and Node.js version.
- The smallest public repository, demo operation, or shareable code sample that reproduces the problem.
- Steps to reproduce, the result you expected, and the result you observed.

Use a reduced, shareable sample for problems involving a private repository.
For vulnerabilities, use the [security policy](SECURITY.md). See the [roadmap](ROADMAP.md) before proposing a larger change.

## Submit a change

Explain the user-visible behavior and how you checked it in the pull request. For UI changes, include a screenshot or short recording. For an analyzer regression, add a small fixture that demonstrates the missing or incorrect link.

```sh
npm run lint
npm test
npx playwright-core install chromium
npm run test:browser
```

On Windows, run `npm run build:desktop` followed by `npm run test:desktop` for changes involving the desktop shell.
