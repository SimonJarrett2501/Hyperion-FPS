# HYPERION: Martian Recall — repository instructions

## Context and cost
- Start with docs/STATUS.md and use docs/ARCHITECTURE.md as a file map. Read other docs only when relevant.
- Locate relevant code with targeted file listings or searches; do not read the entire repository by default.
- Exclude assets, build output, caches, dependency folders, and generated files from broad searches. Inspect an asset only if the current task needs it.
- Never dump binary files, minified bundles, or embedded resource data into the model context. Keep binary assets as separate files; refer to paths and small metadata.
- Read enough dependent code to implement the requested change correctly; do not skip necessary verification.
- Make focused patches and tests. Avoid unrelated rewrites, duplicate documentation, and speculative scaffolding.
- Keep summaries concise: changed files, tests, unresolved issues.
- Update docs/STATUS.md after substantive changes and update only affected design docs.
- Publish project updates without asking for permission. Describe what changed when reporting the update.

## Design and correctness
- The user owns the Hyperion canon. Preserve confirmed facts; never invent canon, abbreviations, map layouts, asset names, or gameplay constants.
- Ask if a required detail or materially consequential technical choice is unknown.
- Preserve the original game design and early-2000s / DirectX 8 visual direction; do not copy existing games or their assets.
- Keep rendering, simulation, input, gameplay, UI, level data and assets separate.
- Keep runtime asset and module paths relative to their referring document/module so the game works under the GitHub Pages repository subpath and localhost.
- Use explicit units in simulation interfaces; do not assume unspecified movement speeds, HP values, or scale.
- Minimize verification steps and output. Count all tests and checks, including reruns, toward a single limit of 60 per user prompt. Exceed it only when the prompt covers many unrelated mechanics and targeted checks need more coverage.
- Provide all UI elements in both Russian and English. This requirement excludes in-world map content.
- When modeling in Blender, weld coincident vertices at intended joins and verify mesh integrity before applying textures.
- Do not commit credentials, third-party protected assets without authorization, or local/generated output.
- For geometry sharing a surface, check for overlapping coplanar faces before publishing. Remove hidden duplicates, split intersecting markings or give overlays a deliberate depth offset. Check the result from multiple viewing angles.
