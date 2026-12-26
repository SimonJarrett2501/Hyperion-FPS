# Architecture

Static site with native ES modules and relative URLs. No bundler or runtime dependencies.
The entry point is index.html. src/main.js loads controls and level resources and starts the frame loop.

| Path | Responsibility |
| --- | --- |
| src/core/ | Shared state, math, simulation loop, pause and synthesized sound |
| src/player/ | Input and pose blending. stride.js selects leg clips from body-relative velocity and compensates the spine |
| src/weapons/ | RPK-29 state, shots, magazine handling |
| src/physics/ | kinematics.js integrates motion in metres and seconds. movement.js resolves SG-1 level collisions and ray tests |
| src/levels/ | SG-1 resource loader and door interactions |
| src/rendering/ | WebGL 2, GLB decoding, shaders, camera, world and character rendering |
| src/ui/ | HUD, menu styling and labels |
| assets/maps/ | sg1.json (collision, doors, lights and draw ranges), sg1.mesh.bin (56 bytes per vertex) |
| assets/textures/ | Baked JPEG lightmap, labels and Hyperion stencil |
| assets/models/ | Legioner-RPK29.glb.bin (soldier, weapon, textures and directional animation clips), Hyperion-SG1.glb (standalone scene for editors) |
| scripts/dev.mjs | Local HTTP server |
| tests/ | Server and resource checks |

The .bin files are gzip streams. The browser decodes them with DecompressionStream. Serve them as binary without setting Content-Encoding to gzip for the file's own compression. To extract the character for editing, run `gzip -dc assets/models/Legioner-RPK29.glb.bin > Legioner-RPK29.glb`. The game loads optimized map buffers instead of downloading the editor scene.
