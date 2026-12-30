# Design requirements

Confirmed direction from prior project discussion; details still require implementation and validation with the author.

- Original linear browser FPS on Mars; early-2000s / DirectX 8 visual aesthetic, reddish-brown atmospheric haze outdoors, warm baked-looking interior lighting and simple shadows.
- High movement speed with heavy braking and strafing inertia; Martian gravity. A direct wall impact at maximum available standing speed causes a fall at 25% stamina or less and a stumble above 25%.
- Armor and health are separate. Regenerating armor loses airtightness below a threshold. Life support matters.
- Chiral syringes restore health over 30 seconds with temporary accuracy and speed disadvantages.
- Reconstruction at «Новый-ВЫ» restores health and retains inventory except dropped items. Remaining armor and suit damage marks persist until repair.
- Initial weapon RPK-29; other weapons as the design develops. Maximum five grenades.
- Delta enemies wear black armor with red markings/lenses; aggressive behavior.
- Storms reduce visibility. An airlock wall control closes both doors, then changes pressure over five seconds. Only the pressure-matched door opens.
- An open visor in the exterior atmosphere causes progressive double vision and FOV sway. Disable sprint after 30 seconds. Restart automatically after two minutes. Closing the visor or restoring cabin pressure clears the timer immediately and vision recovers smoothly. No suffocation sound.
- A fatal fall from the bridge triggers immediate transfer to the station and preserves the current world. Barriers must prevent jumping over the road closure.
- Self-repair adds 15% armor and restores airtightness; engineer repair fully restores armor.
- «Арматура» has construction/repair and combat modes.

No unspecified numerical thresholds, weapon statistics, layouts, mission sequences, or engine-specific implementation assumptions have been fixed by this document.
