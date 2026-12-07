# ClearCode

**Understand an unfamiliar JavaScript, TypeScript, or Svelte codebase through an interactive 3D map.**

[![CI][ci-badge]][ci-link]
[![License: MIT][license-badge]][license-link]
[![Status: Early development][status-badge]][status-link]
[![Node.js: 22+][node-badge]][quick-start-link]
[![Analysis: Local][analysis-badge]][privacy-link]

Open a local folder or a public GitHub repository, follow an operation across files, and jump to the source behind a connection. ClearCode analyzes source code on your device and runs in a browser or as a Windows desktop preview.

[Quick start](#quick-start) · [What you can do](#what-you-can-do) · [How it works](#how-it-works) · [Contributing](CONTRIBUTING.md) · [Releases](https://github.com/saveriobutright/ClearCode/releases)

![ClearCode’s reservation demo showing a 3D graph, sidebar navigation, and the details of the reservation component](assets/clearcode-demo.png)

## Quick start

**Requirements:** Node.js 22 or newer, npm, and a recent Chromium-based browser such as Chrome, Edge, or Brave.

```sh
git clone https://github.com/saveriobutright/ClearCode.git
cd ClearCode
npm ci
npm start
```

Open [the introduction](http://127.0.0.1:4173/) for a short interactive tour, or go straight to [the workspace](http://127.0.0.1:4173/workspace). Select **Segui una prenotazione** to step through the built-in reservation demo, then switch the outcome to see the other branch.

Use the **IT / EN** selector to switch between Italian and English. The built-in reservation demo has localized source files and identifiers for both languages. Imported source stays in its original language.

- **Local project:** Choose **Apri progetto → Apri cartella** and select a folder.
- **Public repository:** Choose **Apri progetto → Importa da GitHub** and paste a repository URL. The import dialog includes a Book Store example with create and delete operations.

On Windows, if PowerShell blocks the npm script shim, use `npm.cmd ci` and `npm.cmd start`.

### Windows desktop preview

From the repository folder on Windows x64, run:

```powershell
npm.cmd ci
npm.cmd run build:desktop
& ".\dist\ClearCode-win32-x64\ClearCode.exe"
```

The first build downloads a pinned Electron runtime. The portable ZIP at `dist/ClearCode-win32-x64.zip` includes the runtime. Extract the entire archive before launching the executable on another machine.

The desktop preview opens in the workspace and restores the last saved project from a separate desktop profile. It uses Desktop Acrylic on Windows 11 22H2 or later and attempts Windows composition blur on older builds. ClearCode uses its own tinted background when system blur is unavailable.

## What you can do

| Feature | What it gives you |
| --- | --- |
| **3D project graph** | Rotate and zoom. Switch between **Macroaree** and **File**, and choose which connections to display. |
| **Fullscreen workspace** | Explore with floating panels for project tools and operations. Follow a selected operation on the same graph with step controls and source alongside it. Save or discard pending settings changes when closing the fullscreen settings panel. |
| **Search and focus** | Press `Ctrl+K` or `Cmd+K` to find commands, operations, files, or functions. Select a code result to center it and open its source. Use **Metti a fuoco** to explore the selected node’s neighbors one level at a time. |
| **Connection evidence** | Click a graph arrow or use **Esamina le frecce della vista**. See whether the link was resolved or inferred and jump to its source line when available. |
| **Recent projects** | Reopen up to five imported projects from **Progetti recenti**, with their selected operation, node, and view. Saved copies can be reopened offline. |
| **Operation explorer** | Follow an HTTP operation from recognized React events through Express routes to the response and client promise handlers. **Segui il percorso** reveals links one step at a time and offers separately detected outcomes. Select **Segui da qui** on any indexed function to start a trace there. |
| **README context** | Show a project description from the root README and attach documentation to resolved operations when endpoints or screen captions match. |
| **Source inspection** | Inspect source lines, inferred explanations, callers, and recognized test cases. |
| **Interactive exercises** | Change inputs or edit a supported function in isolation and see which branches it takes. |
| **Guides and PDF export** | Read a project overview or an operation-specific guide and download the current view as a PDF. |

**Default shortcuts.** `Ctrl+K` or `Cmd+K` opens quick actions, `F` enters graph fullscreen, `Esc` exits it, and `Space` recenters the graph. Use **Keyboard shortcuts** in Quick Actions or graph settings to customize the bindings.

## How it works

A loopback HTTP server serves the web app. The desktop preview serves packaged assets through a local Electron protocol. Both use a Web Worker with the TypeScript compiler and the Svelte parser and share the analysis model behind the graph and guide.

| Path | Responsibility |
| --- | --- |
| [`src/analysis/`](src/analysis/) | Source parsing, call and operation discovery, and the exercise interpreter |
| [`src/graph/`](src/graph/) | Graph model, layout, and canvas rendering |
| [`src/guide/`](src/guide/) | Project and operation reports, plus PDF export |
| [`src/import/`](src/import/) | Local folder and GitHub imports, browser-local project snapshots |
| [`src/ui/`](src/ui/) | Application shell, inspector, controls, styles, and built-in demo |
| [`desktop/`](desktop/) | Electron window, local asset protocol, and Windows backdrop integration |
| [`server.mjs`](server.mjs) | Local HTTP server |

## Development checks

```sh
npm run lint
npm test
npx playwright-core install chromium
npm run test:browser
```

Unit tests cover source analysis, graph filtering, imports, and exercises. The Chromium suite runs the reservation tour, checks graph interactions and search, restores an imported fixture after reload, and verifies PDF export.

GitHub Actions runs these checks on pushes to `main` and pull requests targeting it. See the [changelog](CHANGELOG.md) for release notes.

## Privacy and network

Local source files are analyzed on your device. Recent projects include a copy of the imported source in local app storage. Remove a project from **Progetti recenti** to delete its saved copy. The desktop preview uses its own profile. Web storage is specific to the browser profile and the app's local address.

The demo and local folder imports work offline once dependencies are installed. GitHub imports download public source files. To inspect a private repository, import a local checkout. Selecting the optional Satoshi font contacts Fontshare.

## Current limitations

- ClearCode builds a map from **static analysis**. Dynamic calls, custom module aliases, and some external dependencies may be missing from the graph.
- HTTP flow detection follows statically resolved frontend calls to Axios or fetch and links them to directly declared Express routes by method and path. Axios instances with a static base URL are supported across local imports. Relative URLs with a runtime-only base URL remain unresolved.
- README context is optional and limited to 64 kB. It provides labels and references for operations supported by source evidence.
- The exercise interpreter supports a subset of JavaScript and TypeScript. It evaluates isolated examples rather than launching the imported application or running its test suite.
- Imports accept up to **250 source files**, **300 kB per file**, and **5 MB in total**.

## License

ClearCode’s original code is licensed under the [MIT License](LICENSE). The bundled [fonts](src/ui/fonts/) include their SIL Open Font License notices. [GSAP](assets/vendor/gsap.min.js) is distributed under its [standard license](https://gsap.com/standard-license/).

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
