import * as THREE from "three";

// What the view outside shares between its parts (Outside.tsx and Trees.tsx).

/** the view's clock, so the trees sway together and the air moves with them; set once a frame by Outside */
export const TIME = { value: 0 };
/** a point's size in pixels for each metre of it at one metre away: set from the lens once a frame */
export const POINT_SCALE = { value: 800 };

/** the ground: the house stands at the top of a bluff; below it the hillside runs down to the shore at about 100 m */
export function groundY(x: number, z: number) {
  const r = Math.hypot(x, z), a = Math.atan2(x, -z);
  const bumps = Math.sin(a * 5 + r * 0.05) * 0.8 + Math.sin(a * 13 - r * 0.11) * 0.4;
  const t = THREE.MathUtils.smoothstep(r, 5, 20);
  return -2 - 7.5 * t - 4.5 * THREE.MathUtils.clamp((r - 20) / 80, 0, 1) + bumps * Math.min(1, r / 25);
}
