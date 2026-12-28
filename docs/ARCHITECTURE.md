# Architecture

Static site with native ES modules and relative URLs. No bundler or runtime dependencies.
The entry point is index.html. src/main.js loads controls and level resources and starts the frame loop.

| Path | Responsibility |
| --- | --- |
| src/core/ | Shared state, math, simulation loop, shared manual and automatic reset, pause, sample decoding and Web Audio playback |
| src/player/ | Input, optics.js for zoom timing and projection, and pose blending. stride.js selects leg clips from body-relative velocity and compensates the spine |
| src/weapons/ | RPK-29 state, shots, magazine handling |
| src/physics/ | kinematics.js integrates motion in metres and seconds. movement.js resolves collisions and ray tests using the truck surface heights in sg1.js. cargo.js handles oriented crate rims and roof support |
| src/levels/ | SG-1 resource loader, door interactions, atmosphere.js for pressure and hypoxia, layout.js for spawn, zone names, ramp, bridge and roof heights |
| src/rendering/ | WebGL 2, GLB decoding, shaders, camera, world, character rendering and vision.js for visor optics and hypoxia |
| src/ui/ | boot.js for loading and reveal, HUD, menu styling, Russian source labels and English translations (language.js, versioned via the import map in index.html) |
| assets/ui/ | helios.svg provides the SMIL tracks and the final HUD figure |
| assets/audio/ | Original MP3 effects. samples.js lists runtime clips, gain and per-step offsets. Walk and run dirt are excluded from loading. |
| assets/maps/ | sg1.json (collision, doors, lights and draw ranges), sg1.mesh.bin (56 bytes per vertex) |
| assets/textures/ | Baked JPEG lightmap, door.jpg, labels, Hyperion stencil and mars.jpg panorama |
| assets/models/ | Legioner-RPK29.glb.bin (soldier, weapon, textures and directional animation clips), Hyperion-SG1.glb (standalone scene for editors) |
| scripts/dev.mjs | Local HTTP server |
| tests/ | Server and resource checks |

The .bin files are gzip streams. The browser decodes them with DecompressionStream. Serve them as binary without setting Content-Encoding to gzip for the file's own compression. To extract the character for editing, run `gzip -dc assets/models/Legioner-RPK29.glb.bin > Legioner-RPK29.glb`. The game loads optimized map buffers instead of downloading the editor scene.

The map uses metres, +X toward the valley, +Z toward the south gate. The last two solid bounds correspond to the SG-1 vehicles. Door leaf and lever groups start at 1 and 2 and advance by two per door. Moving groups store local finish UVs in floats 6–7 and a lightmap sentinel of (-1, -2) in floats 12–13, with zero-based offsets. The shader samples door.jpg before lighting so the grain follows each hinge. Static meshes retain world-space detail.

KD-MO windows use two glass surfaces (15 and 14) with wire mesh (13) between them. A sky shell (12) projects the 180° × 135° panorama by view direction at a 3 km reference distance, mirrored for the west half. The background is behind the electrical room so its concrete return and steel trim occlude the valley. The editor scene uses a separate UV dome and wire geometry.

Levels use a descending ramp from Z 30.5 to 56.5 and a flat hall after it. The two-dimensional building footprint in layout.js bounds support, ray hits, ceilings, pressure and HUD zones. North of Z −10.7, only the rectangles in `deck` support the player. Group 101 holds one local-space cargo mesh, group 102 one barricade. Rendering, character collision and shot tests share the placement arrays in sg1.json. The collision over each barricade extends above jump height. Materials 16–19 mark steel grating, pressure button, door indicators and terrain.

`rendering/bridge.js` continues the northern deck visually beyond Z −92 m. One small mesh covers two 12.79 m bays with alternating braces. WebGL instances it ten times, then blends the distant spans into the same view-dependent panorama as the sky. Only the renderer uses this geometry. Visibility checks include the sightline through the glazed airlock doors. `rendering/visibility.js` bounds the static opaque mesh in blocks at load time and merges adjacent visible ranges for drawing.

Atmosphere time advances with simulation ticks. The controller waits for closed leaves before timing pressure changes. The exterior and depressurized chamber share one exposure state. The postprocess uses a single framebuffer copy only during exposure and visual recovery. HUD text remains outside this pass.


The first-person lens pass reads the animated visor position from `live.visor`. It blurs the periphery with mip levels from the current frame. Hybrid IR adds scan interference and a thermal palette. Each entry in `game.enemies` supplies a decoded model, a world transform and the pose and world arrays from `poseAt`. The character shader raises the visible surface temperature before the palette pass. Normal depth testing keeps walls opaque.
