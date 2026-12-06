# Contributing to ClearCode

Start with the [local setup](README.md#quick-start) and check the [analyzer’s current scope](README.md#current-limitations). The workspace is currently in Italian. The README and contribution guide are in English.

## Report a problem

Open a [GitHub issue](https://github.com/saveriobutright/ClearCode/issues) and include:

- The ClearCode version or commit and your browser, OS, and Node.js version.
- The smallest public repository, demo operation, or shareable code sample that reproduces the problem.
- Steps to reproduce, the result you expected, and the result you observed.

Use a reduced, shareable sample for problems involving a private repository.

## Submit a change

Explain the user-visible behavior and how you checked it in the pull request. For UI changes, include a screenshot or short recording. For an analyzer regression, add a small fixture that demonstrates the missing or incorrect link.

```sh
npm run lint
npm test
npx playwright-core install chromium
npm run test:browser
```
