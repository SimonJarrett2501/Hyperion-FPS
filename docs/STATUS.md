# Project status

The root of main serves the playable SG-1 prototype via GitHub Pages.
Run locally with `npm start`, check server and runtime resources with `npm test`.

- WebGL 2 interior with baked light. Проезд connects КО-МО and КД-МО, the kitchen and rest area, two SG-1 bays and the parts store. The electrical room opens onto КД-МО.
- Spawn and reset at the south end of КД-МО. Both green ВЫХОД signs mark the route from Проезд to the door behind spawn. Eight interior doors work. The two new orange exterior doors remain locked.
- Electrical room floor and ceiling use a single interior surface each. A mesh test checks for duplicate layers.
- Three reinforced double windows overlook the Martian valley. The electrical room facade is visible in front of the panorama.
- First- and third-person movement with lateral, backward and crouching strides. Diagonal movement pivots the pelvis under the upper body.
- Mars jump with conserved horizontal speed in free flight, limited course correction, ground braking and a two-jump climb from the bumper to the hood and then the roof. A planted step is required before another jump.
- Continuous concrete above both end gates, road markings clear of the drains, and recessed lighting in the SG-1 bays, with the same geometry in the editor scene and game.
- Animated Legioner with visor and facial controls, RPK-29 draw, stow, automatic hip fire, aimed single shots and reload.
- HUD, pause menu and procedural Web Audio.

No combat NPCs, campaign or working damage system yet. Health and armor indicators are placeholders.
- Russian and English UI. The buttons in the Esc / P menu remember the language in local storage when available. In-world signage stays in Russian.
