# Architecture

Browser ES modules, small files organized by responsibility. The renderer and physics engine are not selected yet. The current entry point is src/main.js; no runtime dependencies have been installed.

| Path | Responsibility | State |
| --- | --- | --- |
| src/core/ | Game loop, lifecycle, shared interfaces | Planned |
| src/player/ | Input, movement, BIST status | Planned |
| src/weapons/ | Weapon state and interactions | Planned |
| src/ai/ | NPC behavior | Planned |
| src/physics/ | Collision and movement simulation | Planned |
| src/levels/ | Level loading and scene data | Planned |
| src/rendering/ | Renderer and visual effects | Planned |
| src/ui/ | HUD and menus | Planned |
| assets/models/ | Original models, separate from code | Empty |
| assets/textures/ | Texture files | Empty |
| assets/audio/ | Audio resources | Empty |
| assets/maps/ | Level geometry/data | Empty |
| scripts/dev.mjs | Local static development server | Implemented |
| tests/ | Automated tests | Implemented: server smoke tests |

## Boundaries

Game state and gameplay logic should not depend on HTML UI or the visual renderer. Level definitions refer to assets by path or identifier. Keep large binary files out of source code, and record only needed asset metadata in small manifests. Consider Git LFS before adding large binaries; do not add an LFS dependency until needed.

Use coherent module APIs and focus development on one feature at a time. The folder placeholders are intended to be replaced as real modules are implemented.
