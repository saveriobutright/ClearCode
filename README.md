# ClearCode

**Explore an unfamiliar JavaScript, TypeScript, or Svelte codebase from the project overview down to the source.**

[![CI][ci-badge]][ci-link]
[![License: MIT][license-badge]][license-link]
[![Status: Early development][status-badge]][status-link]
[![Node.js: 22+][node-badge]][quick-start-link]
[![Analysis: Local][analysis-badge]][privacy-link]

ClearCode turns a local folder or a public GitHub repository into an interactive 3D graph. Start with a high-level map, follow an operation across files, then open the source with notes tied to individual lines. Use the built-in exercises to try a small function in isolation, or export the current guide as a PDF.

[Quick start](#quick-start) · [What you can do](#what-you-can-do) · [How it works](#how-it-works)

![ClearCode showing the reservation demo, with an interactive project graph and a project inspection panel](assets/clearcode-demo.png)

*The built-in reservation demo. The interface currently uses Italian labels and displays the name “Codice in chiaro.”*

## Quick start

**Requirements:** Node.js 22 or newer, npm, and a recent Chromium-based browser such as Chrome, Edge, or Brave.

```sh
git clone https://github.com/saveriobutright/ClearCode.git
cd ClearCode
npm ci
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173/) to explore the built-in demo.

- **Local project:** Select **Apri cartella** and choose the project folder.
- **Public repository:** Select **Importa da GitHub** and paste a repository URL. To try a real codebase, use [Book Store Project](https://github.com/JosephDoUrden/Book-Store-Project) and select its create or delete book operation.

On Windows, if PowerShell blocks the npm script shim, use `npm.cmd ci` and `npm.cmd start`.

## What you can do

| Feature | What it gives you |
| --- | --- |
| **3D project graph** | Rotate and zoom. Switch between inferred project areas in **Generale** and actual files in **Specifica**. Expand a node in the side panel or open its subgraph. |
| **Operation explorer** | Follow an HTTP operation from recognized React events through Express routes to the response and client promise handlers. **Segui il percorso** reveals links one step at a time and offers separately detected outcomes. Select **Segui da qui** on any indexed function to start a trace there. |
| **README context** | Show a project description from the root README and attach documentation to resolved operations when endpoints or screen captions match. |
| **Source inspection** | Inspect source lines, inferred explanations, callers, and recognized test cases. |
| **Interactive exercises** | Change inputs or edit a supported function in isolation and see which branches it takes. |
| **Guides and PDF export** | Read a project overview or an operation-specific guide and download the current view as a PDF. |

**Keyboard shortcuts:** `Ctrl+K` or `Cmd+K` opens the command palette. `Alt+G` opens GitHub import, `Alt+O` opens the folder picker, and `Alt+←` moves up one level in the graph.

## How it works

A loopback HTTP server serves the application. A Web Worker analyzes imported files in the browser with the TypeScript compiler and the Svelte parser. The graph and guide use the same analysis model.

| Path | Responsibility |
| --- | --- |
| [`src/analysis/`](src/analysis/) | Source parsing, call and operation discovery, and the exercise interpreter |
| [`src/graph/`](src/graph/) | Graph model, layout, and canvas rendering |
| [`src/guide/`](src/guide/) | Project and operation reports, plus PDF export |
| [`src/import/`](src/import/) | Local folder and GitHub imports |
| [`src/ui/`](src/ui/) | Application shell, inspector, controls, styles, and built-in demo |
| [`server.mjs`](server.mjs) | Local HTTP server |

## Development checks

```sh
npm run lint
npm test
npx playwright-core install chromium
npm run test:browser
```

The lint script checks JavaScript syntax, relative imports, and trailing whitespace. Unit tests cover source analysis, graph filtering, imports, and exercises. The Chromium test starts a temporary local server, imports a fixture folder, opens an operation, and downloads a PDF. The tests use local fixtures or simulated GitHub responses.

GitHub Actions runs these checks on pushes to `main` and pull requests targeting it. See the [changelog](CHANGELOG.md) for release notes.

## Privacy and network

Local source files stay in the browser. Once dependencies are installed, the demo and local folder imports work offline. Public repository imports download source files from GitHub and analyze them on your device. To inspect a private repository, import a local checkout with **Apri cartella**.

## Current limitations

- ClearCode builds a map from **static analysis**. Dynamic calls, custom module aliases, and some external dependencies may be missing from the graph.
- HTTP flow detection follows statically resolved frontend calls to Axios or fetch and links them to directly declared Express routes by method and path. Axios instances with a static base URL are supported across local imports. Relative URLs with a runtime-only base URL remain unresolved.
- README context is optional and limited to 64 kB. It provides labels and references for operations supported by source evidence.
- The exercise interpreter supports a subset of JavaScript and TypeScript. It evaluates isolated examples rather than launching the imported application or running its test suite.
- Imports accept up to **250 source files**, **300 kB per file**, and **5 MB in total**.

## License

ClearCode is licensed under the [MIT License](LICENSE).

[ci-badge]: https://github.com/saveriobutright/ClearCode/actions/workflows/ci.yml/badge.svg?branch=main
[ci-link]: https://github.com/saveriobutright/ClearCode/actions/workflows/ci.yml
[license-badge]: https://img.shields.io/badge/license-MIT-0F372B?style=flat-square
[license-link]: LICENSE
[status-badge]: https://img.shields.io/badge/status-early%20development-E8392B?style=flat-square
[node-badge]: https://img.shields.io/badge/Node.js-22%2B-0F372B?style=flat-square&logo=nodedotjs&logoColor=white
[analysis-badge]: https://img.shields.io/badge/analysis-local-0F372B?style=flat-square
[status-link]: #current-limitations
[quick-start-link]: #quick-start
[privacy-link]: #privacy-and-network
