# Changelog

## 0.3.1

- Start the Windows fullscreen smoke test even when the narrow layout collapses the node list.

## 0.3.0

- Inspect potential impact from a function, with source evidence for callers, tests, operations and unresolved calls.
- Compare two local revisions and inspect changed files, symbols and dependency links.
- Resolve local TypeScript aliases, workspace packages and finite dynamic imports. Reuse unchanged parses and show cancellable progress on imports.
- Build and test the packaged Windows app in CI and publish a portable prerelease with a SHA-256 checksum from a version tag.
- Add a portable Windows preview with a dedicated workspace, restored projects, and a system backdrop where supported.
- Add fullscreen graph exploration with floating tools and operation panels. Follow an operation directly on the fullscreen graph.
- Add configurable keyboard shortcuts, including graph recentering and separate fullscreen entry and exit bindings.
- Keep fullscreen settings interactive and prompt to save or discard pending changes when dismissed.
- Add an Italian/English language selector and localize the built-in reservation project down to its source files and function names.
- Add an interactive introduction and a separate workspace with project navigation, grouped graph tools, light and dark themes, and saved graph appearance.
- Find commands, operations, files, and functions with Quick Actions. Graph searches center the result and open its source.
- Focus on a graph node, expand its neighbors one level at a time, and inspect the source evidence behind visible connections.
- Reopen up to five imported projects from browser storage, with their selected operation, node, and focused view.
- Cover graph search, arrow selection, neighborhood expansion, and project restoration in the Chromium test.

## 0.2.0

- Choose how much detail to show in the graph and whether to display links between areas, individual components, or both.
- Follow operations in a full-screen graph with smooth camera transitions, curved animated arrows, and links that accumulate as you advance. Explore related flows and alternate outcomes where the analyzer identifies them.
- Read plain-language Italian explanations of what a component does, how it connects to other components, and what each operation step changes or returns.
- Use an overview based on detected capabilities and follow the same explanations in the operation guide and its PDF export.
- Resolve more links across JavaScript, TypeScript, and Svelte, including component bindings, literal dynamic imports, and HTTP calls with statically configured base URLs. Use README context to clarify operations supported by source evidence.

## 0.1.0

- Explore local JavaScript, TypeScript and Svelte projects and public GitHub repositories in an interactive 3D graph.
- Follow detected operations across files and inspect related source, callers and recognized test cases.
- Try isolated exercises and export project or operation guides as PDFs.
- Run source checks, unit tests and a Chromium smoke test locally or through GitHub Actions.

See [Current limitations](README.md#current-limitations) for the scope of the static analyzer.

