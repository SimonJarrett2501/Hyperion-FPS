# Design requirements

Confirmed direction from prior project discussion; details still require implementation and validation with the author.

- Original linear browser FPS on Mars; early-2000s / DirectX 8 visual aesthetic, reddish-brown atmospheric haze outdoors, warm baked-looking interior lighting and simple shadows.
- High movement speed with heavy braking and strafing inertia; Martian gravity. Stamina can affect movement.
- Armor and health are separate. Regenerating armor loses airtightness below a threshold. Life support matters.
- Chiral syringes restore health over 30 seconds with temporary accuracy and speed disadvantages.
- «Новый-ВЫ» reconstruction checkpoints; retain inventory except items dropped.
- Initial weapon RPK-29; other weapons as the design develops. Maximum five grenades.
- Delta enemies wear black armor with red markings/lenses; aggressive behavior.
- Storms reduce visibility. An airlock wall control closes both doors, then changes pressure over five seconds. Only the pressure-matched door opens.
- An open visor in the exterior atmosphere causes progressive double vision and FOV sway. Disable sprint after 30 seconds. Restart automatically after two minutes. Closing the visor or restoring cabin pressure clears the timer immediately and vision recovers smoothly. No suffocation sound.
- Falling off the bridge also restarts the level. Barriers must prevent jumping over the road closure.
- Self-repair adds 15% armor and restores airtightness; engineer repair fully restores armor.
- «Арматура» has construction/repair and combat modes.

No unspecified numerical thresholds, weapon statistics, layouts, mission sequences, or engine-specific implementation assumptions have been fixed by this document.
