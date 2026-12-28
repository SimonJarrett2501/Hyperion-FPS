# Project status

The root of main serves the playable SG-1 prototype via GitHub Pages.
Run locally with `npm start`, check server and runtime resources with `npm test`.

- Location.blend edits are in both the playable mesh and Hyperion-SG1.glb. The kitchen has a separate baked finish for painted parts and repaired UVs on the worktop and sink. A continuous rear strip meets the backsplash, and all spout segments use the same metal finish.
- All four SG-1 headlamp mounts have welded 16-sided tubes. The ramp lightmaps no longer include the removed tower wall across the road, stripes and drains.
- Both end panels on the shared crate mesh use local UVs. Only the shader selects tile 17 of the label atlas.
- Standalone New-You station preview at `editor/`. The viewer simulates proximity and reconstruction, supports frame stepping and exports five GLB clips. The game shares the same rig and a 0.3 m body lift. The station in the extended vestibule behind spawn opens within 10 m and folds away outside that radius. Death and respawn remain independent.
- WebGL 2 interior with baked light. Проезд connects КО-МО and КД-МО, the kitchen and rest area, two SG-1 bays and the parts store. The electrical room opens onto КД-МО.
- Spawn and reset at the south end of КД-МО. Both green ВЫХОД signs mark the route from Проезд to the door behind spawn. The rear door leads to the 4° ramp and container warehouse. The ten prior doors are operable, with two additional doors at the ramp and bridge.
- A 10 m vaulted warehouse contains 18 instances of the supplied cargo crate, two closed vehicle gates and an elevated control booth with a sliding side door. Single crates have a sloping boot catch at the rim. Stacked crates expose only the highest lid. The unfinished service truck is excluded.
- The KO-MO airlock is bidirectional. Aim at the pressure panel and press E, wait for both doors and the five-second cycle, then open the green side. The service walkway has a broken span, a crosswalk to the concrete roadway and two impassable barriers on the road.
- All twelve swinging doors and their levers carry a shared baked finish in local UV space, including the editor scene.
- Longitudinal ties continue from the first four piers through the tower into the continuous hillside. The roadway and service deck stop at the original entrances. Only the centreline is dashed.
- The stepped roof has unequal slopes and two ribs. The switch room projection extends from the foundation up to the roof.
- Floor support ends at the building footprint, including the recessed window wall. Falling outside cannot trigger indoor labels or airlock pressure.
- Beyond the barricades the road, service deck and pier rows continue into the valley haze. The extension uses one instanced draw when visible. The playable area and shot tests are unchanged.
- The visor protects the soldier outside. Double vision, FOV sway, sprint loss at 30 s and death at 120 s are silent. Both hypoxia and falling to foundation height restart the level. No death animation.
- Electrical room floor and ceiling use a single interior surface each. A mesh test checks for duplicate layers.
- Three reinforced double windows overlook the Martian valley. The electrical room facade is visible in front of the panorama.
- First- and third-person movement with lateral, backward and crouching strides. Diagonal movement pivots the pelvis under the upper body.
- Mars jump with conserved horizontal speed in free flight, limited course correction, ground braking and a two-jump climb from the bumper to the hood and then the roof. A planted step is required before another jump.
- Continuous concrete above both end gates, road markings clear of the drains, and recessed lighting in the SG-1 bays, with the same geometry in the editor scene and game.
- Animated Legioner with visor and facial controls, RPK-29 draw, stow, automatic hip fire, aimed single shots and reload. The left elbow stays bent and out to the side during magazine pickup.
- The Helios emblem cycles during loading and moves into the HUD after the first frame is ready. Both gauges fill before the 500 ms reveal. Play begins automatically. The first gesture enables audio and pointer capture.
- B raises or lowers the visor. T switches between visible light and hybrid IR with the visor down. Hold Z to zoom from 1× to 4× in 1.2 s. In third person Z plays sound only. Y cycles facial expressions. The zone name is in the pause menu.
- Web Audio. The visor mode switch and both zoom directions use supplied MP3s. The RPK draw, stow, firing, aiming, reload (including the discarded magazine impact), visor, doors, pressure cycle and footsteps use supplied recordings. Both visor directions use helmet-visor.mp3. Dirt steps are stored for future use only.

- Russian and English UI. The buttons in the Esc / P menu remember the language in local storage when available. In-world signage stays in Russian.

- Every level start sends six Delta soldiers from the control booth over the rail into a roaming warehouse patrol. Patrols move at 2.875 m/s with half the running cadence. Moving into cover and rushing retain the 5.75 m/s run. They check their field of view and line of sight down the ramp. Crouching reduces detection range, especially next to a wall or crate. First contact sends the squad to separate ambush posts. At 8 m from a waiting soldier or on the first RPK hit they break cover together, then manoeuvre and fire bursts from the supplied AKM. They stay in the hall. Live soldiers show white in hybrid IR. A lethal hit releases the rifle and switches the skeleton to a ragdoll. The body and weapon settle independently at a fixed 120 Hz with bounded joint travel and damping. Limb capsules resolve contacts within each body. Tucked legs extend after impact, then the body slides to rest. Other bodies and dropped rifles cannot kick it back into motion.
- The 19 supplied Delta voice recordings play in positional stereo on the ramp and in the hall. Each soldier keeps a pitch between the source and +9%. Patrol and attack alternate speakers with a 10–25 second personal interval. On detection one soldier calls a random ambush order. The entire squad then waits silently until the attack. Death cries can interrupt the victim and overlap one voice.
- Player and Delta shots test animated body regions against the nearest obstacle. Delta soldiers have 25 health and no armour. Player health and armour start at 100. A protected chest absorbs the entire hit, including the one that breaks the armour. An exposed face hit kills instantly. Other protected regions take half damage. The Helios figure tracks successive hits separately for each region. Player death restarts the level.
