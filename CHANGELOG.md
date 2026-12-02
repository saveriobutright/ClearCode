# Changelog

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

The interface currently uses Italian labels. See [Current limitations](README.md#current-limitations) for the scope of the static analyzer.

