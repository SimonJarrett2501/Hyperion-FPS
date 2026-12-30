# Architecture

Static site with native ES modules and relative URLs. No bundler or runtime dependencies.
The entry point is index.html. src/main.js shows the title, starts one shared level preload and waits for New Game before starting the frame loop. Later runs reuse that loop and GPU resources.

| Path | Responsibility |
| --- | --- |
| editor/ | Standalone station viewer and baked GLB export. |
| src/station/ | model.js loads the rig in assets/models/new-you.glb. motion.js evaluates reversible motion, local transforms and lights without the DOM. |
| src/core/ | Shared state, math, simulation loop, level reset and player recovery, sample decoding and Web Audio playback. stasis.js integrates the exponential speed curve in real seconds. game.js gates simulation ticks and audio.js suspends world audio at zero speed. Menu cues run on a separate context. acoustics.js mixes room reflections, pressure, wind, ringing and nearby map lights. extraLampPositions in sg1.json covers static emitters without glow sprites |
| src/player/ | footing.js classifies impacts and times fatigue recovery, poses and audio cues. balance-pose.js controls the planted boots, bracing arms and rifle for prone and backward falls. injection.js targets the valve on the original Spine mesh with left-arm IK. treatment.js tracks the dose, shared stamina and repairs. Input, optics.js for zoom timing and projection, and pose blending. stride.js selects leg clips from body-relative velocity and compensates the spine |
| src/combat/ | balance.js for prototype tuning, arena.js for paths and cover, battle.js for patrol, detection and squad orders, voices.js for speaker timing and voice banks, ballistics.js for stance spread and bullet sounds, damage.js for hits, rig.js for animation, ragdoll.js for falls and settling, selfContact.js for contacts within one skeleton |
| src/weapons/ | RPK-29 state, shots, magazine handling |
| src/physics/ | kinematics.js integrates motion in metres and seconds. movement.js resolves collisions and ray tests using the truck surface heights in sg1.js. cargo.js handles oriented crate rims and roof support. warehouse.js bins overhead triangles for head clearance. surfaces.js traces shots against indexed mesh triangles. physics/decals.js clips marks in local space and rendering/decals.js batches them at the current object transforms. |
| src/levels/ | SG-1 resource loader, door interactions, controls.js for switch placements and aiming, atmosphere.js for pressure and hypoxia, layout.js for spawn, zone names, ramp, bridge and roof heights |
| src/rendering/ | supplies.js builds the injector and repair case with shared interaction and impact geometry. WebGL 2, GLB decoding, shaders, camera, world, character rendering and vision.js for visor optics and hypoxia |
| src/ui/ | boot.js for loading and reveal, HUD, menu.js for shared navigation, menu.css for the pause hologram, title.js and title.css for the poster, radio.js for the menu audio and interference meter, Russian source labels and English translations (language.js, versioned via the import map in index.html) |
| assets/ui/ | helios.svg provides the SMIL tracks and the final HUD figure. title.webp is the background poster. english.svg combines the US and UK flags for the title language selector. panel.woff and selection.svg draw the pause controls |
| assets/audio/ | Original MP3 effects. samples.js lists runtime clips, gain and per-step offsets. Delta SFX is encoded in delta/ as mono MP3s. core/audio.js tracks the source position, listener orientation and individual rate. Walk and run dirt are excluded from loading. |
| assets/maps/ | sg1.json (collision, doors, lights and draw ranges), sg1.mesh.bin (56 bytes per vertex) |
| assets/textures/ | Baked JPEG lightmap, door.jpg, labels, Hyperion stencil and mars.jpg panorama |
| assets/models/ | Legioner-RPK29.glb.bin (soldier, weapon, textures and directional animation clips), Hyperion-SG1.glb (editable scene with embedded textures, including the kitchen finish) |
| scripts/dev.mjs | Local HTTP server |
| tests/ | Server and resource checks |

The .bin files are gzip streams. The browser decodes them with DecompressionStream. Serve them as binary without setting Content-Encoding to gzip for the file's own compression. To extract the character for editing, run `gzip -dc assets/models/Legioner-RPK29.glb.bin > Legioner-RPK29.glb`. The game loads optimized map buffers instead of downloading the editor scene.

The playable airlock uses assets/models/airlock.bin converted from пульт шлюза.glb, with shared button geometry. Five little-endian uint32 vertex counts precede the SG-1 vertex streams for the housing, pointer, lens, button frame and cap. The last 1024 × 64 bytes are the used rows of the original glyph mask. Rendering and shot queries share the animated transforms in rendering/controls.js. The old static panel was removed from the runtime map.

The map uses metres, +X toward the valley, +Z toward the south gate. The last two solid bounds correspond to the SG-1 vehicles. Door leaf and lever groups start at 1 and 2 and advance by two per door. Moving groups store local finish UVs in floats 6–7 and a lightmap sentinel of (-1, -2) in floats 12–13, with zero-based offsets. The shader samples door.jpg before lighting so the grain follows each hinge. Static meshes retain world-space detail.

KD-MO windows use two glass surfaces (15 and 14) with wire mesh (13) between them. A sky shell (12) projects the 180° × 135° panorama by view direction at a 3 km reference distance, mirrored for the west half. The background is behind the electrical room so its concrete return and steel trim occlude the valley. The editor scene uses a separate UV dome and wire geometry.

Levels use a descending ramp from Z 30.5 to 56.5 and a flat hall after it. The two-dimensional building footprint in layout.js bounds support, ray hits, ceilings, pressure and HUD zones. North of Z −10.7, only the rectangles in `deck` support the player. Group 101 holds one local-space cargo mesh, group 102 one barricade. Rendering, character collision and shot tests share the placement arrays in sg1.json. The collision over each barricade extends above jump height. Materials 16–19 mark steel grating, pressure button, door indicators and terrain.

`rendering/bridge.js` continues the northern deck visually beyond Z −92 m. One small mesh covers two 12.79 m bays with alternating braces. WebGL instances it ten times, then blends the distant spans into the same view-dependent panorama as the sky. Only the renderer uses this geometry. Visibility checks include the sightline through the glazed airlock doors. `rendering/visibility.js` bounds the static opaque mesh in blocks at load time and merges adjacent visible ranges for drawing.

Atmosphere time advances with simulation ticks. The controller waits for closed leaves before timing pressure changes. External requests persist when the operator walks away. Only a cycle started inside can be cancelled by leaving before the doors seal. The exterior and depressurized chamber share one exposure state. Hypoxia and visor effects share a single framebuffer copy. HUD text remains outside this pass.


The first-person lens pass reads the animated visor position from `live.visor`. It blurs the periphery with mip levels from the current frame. Hybrid IR adds scan interference and a thermal palette. Living enemies use the heat pass with normal depth testing. The Delta model in `rendering/delta.js` uses the supplied turnaround as an atlas and one world-space pose palette per actor. Physics and hits share its joint positions. The Helios HUD maps wounds to the matching SVG group IDs. damage.js computes the fraction of unarmoured damage from wear before the shot using (base^wear − 1) / (base − 1), with wear from 0 to 1. The breastplate and exposed face override this curve.

battle.js uses the same control booth animation and per-ID entry paths for initial deployment and reinforcements. The first lethal hit starts the simulation countdown. At expiry the wave captures all dead IDs. A replacement reuses its slot and voice pitch when it steps through the door, retiring that slot's ragdoll and rifle. A casualty during entry starts the next countdown. Only a full wipe resets squad orders. Player reconstruction continues the countdown, while a level restart clears it.

The supplied AKM FBX was converted to `assets/models/akm.bin` with its diffuse map in `assets/textures/akm.jpg`. After gzip decoding the little-endian stream contains a uint32 vertex count, 13 bytes per vertex (three int16 positions in 0.1 mm, three signed normalized int8 normals and two normalized uint16 UVs), then uint16 triangle indices. The origin is the firing hand and +Z points toward the muzzle.


### New-You station

The game loads the rig once in rendering/scene.js. rendering/station.js draws all rigid parts in one opaque pass with depth-tested light sprites. Paint uses part-local coordinates, the shared detail texture and interpolated distances to hard edges. The placement in levels/layout.js faces the КД-МО threshold. The level floor and weapon rays follow the stepped plinth in the extended vestibule, separate from the sloping road. The core/game.js tick advances the shared motion track by distance or by the recovery sequence in core/reconstruction.js.

During automatic recovery only the player is reset. The combat simulation continues with no live target. Negative sequence times drive the overhead shot and disassembly. At zero the player moves to the station and rendering/transfer.js draws the tunnel while the station wakes. The tunnel cue masks the offscreen wake. Proximity sounds follow changes in stationGoal, while wing and assembly sounds follow crossings of transit and deployEnd. rendering/recovery-camera.js uses physics/camera.js to sweep the centre and padded near-plane corners against the same triangles as weapon rays. rendering/reassembly.js shares a grid and skin transforms with the soldier shader to synchronize square particles with the dissolving or growing surface. The four sources use the lamp nodes from the current rig pose. Manual level resets cancel recovery and the HUD receipt.

For each instance, pass distance in metres and the reconstruction flag to `target`, advance its local time with `advance` and evaluate `poseAt` with that time and an independent clock in seconds. Pass the frame and optional placement matrix to `matrices`. The root lies at the centre of the plinth, Y is up and +Z faces the player. Node extras identify the light colour in the frame. The two red panels are children of the large wings. All lifts are relative to the body except its own lift from the base.

The runtime asset merges geometry from the supplied assembly by matching each part in its closed position. Hidden guides and duplicate lens surfaces are excluded. Vertex colours replace the large source material maps. The editor exports the adjusted motion as Activate, Reconstruct, Retract, Standby and a looping one-second Idle clip. It stores the settings under `extras.station`.
