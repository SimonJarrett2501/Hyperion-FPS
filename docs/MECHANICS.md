# Design requirements

Confirmed direction from prior project discussion; details still require implementation and validation with the author.

- Original linear browser FPS on Mars; early-2000s / DirectX 8 visual aesthetic, reddish-brown atmospheric haze outdoors, warm baked-looking interior lighting and simple shadows.
- High movement speed with heavy braking and strafing inertia; Martian gravity. A direct wall impact at maximum available standing speed causes a fall at 25% stamina or less and a stumble above 25%.
- Armor and health are separate. The breastplate, other metal parts and suit inserts have distinct protection curves. Local wounds accumulate after absorption. Red injuries to the head or either half of the chest are fatal. Regenerating armor loses airtightness below a threshold. Life support matters.
- Arm and hand wounds increase automatic recoil, especially on the right. Right arm wounds also slow aiming. Head wounds cause double vision and tinnitus. Both lower torso halves affect jumps and stamina. Thigh, shin and foot injuries slow movement. They disable sprinting and lower jumps only when one segment is orange or red, or two distinct segments are yellow on the same or opposite legs. The leg and abdominal penalties combine. Symptoms fade in and out with severity. Running and jumping can drain stamina, walking cannot. A jump requires 5–25% of the full bar, depending on injuries.
- The life-support pack passively restores 1 HP every 20 seconds of game time. Local wounds heal proportionally without consuming stamina or applying syringe side effects.
- Chiral syringes restore health and treat existing wounds over 20 seconds. Their temporary movement and vision effects last another 30 seconds.
- Reconstruction at «Новый-ВЫ» heals orange and red wounds, preserves green and yellow wounds and retains inventory except dropped items. Remaining armor and suit damage marks persist until repair.
- Initial weapon RPK-29; other weapons as the design develops. Maximum five grenades.
- RPK-29 and Delta AKM rounds leave the muzzle at 745 and 715 m/s respectively. Martian gravity bends each trajectory. The first contact determines damage and surface marks. Each orange tracer has six faces, a luminous tip and a tail fading to transparent over 0.5 m.
- Delta soldiers recoil along the incoming bullet path. The point of impact controls the direction and strength of body rotation during a hit and the ensuing fall.
- Delta enemies wear black armor with red markings/lenses; aggressive behavior.
- Storms reduce visibility. An airlock wall control closes both doors, then changes pressure over five seconds. Only the pressure-matched door opens.
- An open visor in the exterior atmosphere causes progressive double vision and FOV sway. Disable sprint after 30 seconds. Restart automatically after two minutes. Closing the visor or restoring cabin pressure clears the timer immediately and vision recovers smoothly. No suffocation sound.
- A fatal fall from the bridge triggers immediate transfer to the station and preserves the current world. Barriers must prevent jumping over the road closure.
- Self-repair adds 15% armor and restores airtightness; engineer repair fully restores armor.
- «Арматура» has construction/repair and combat modes.

No unspecified numerical thresholds, weapon statistics, layouts, mission sequences, or engine-specific implementation assumptions have been fixed by this document.
