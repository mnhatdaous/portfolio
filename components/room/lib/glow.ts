import * as THREE from "three";
import { useRoom } from "../store";
import { SKY } from "./sky";
import { canvasTexture } from "./textures";

let glow: THREE.Texture | null = null;

/** what polished metal and glass see round them: a soft picture of the room, the ceiling and walls pale, the floor
 * darker, and the windows bright across the front and down the sides. (The scene has no environment of its own, and
 * metal with nothing to reflect goes dull.) Shared; three.js blurs it to suit each finish. */
export function roomGlow() {
  if (glow) return glow;
  const { texture } = canvasTexture(256, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#e6e0d6");
    g.addColorStop(0.42, "#d8d1c6");
    g.addColorStop(0.5, "#a39b90");
    g.addColorStop(0.56, "#7c766f");
    g.addColorStop(1, "#3f3b37");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // u = 0.25 looks to the front (-z), 0.5 to +x, 0 and 1 to -x
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(w * 0.08, h * 0.16, w * 0.5, h * 0.33);
    ctx.fillRect(w * 0.94, h * 0.16, w * 0.06, h * 0.33);
    ctx.fillRect(0, h * 0.16, w * 0.02, h * 0.33);
  });
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return (glow = texture);
}

/** how bright that picture is now: with the daylight through the windows, and the pendant at night */
export const glowK = () => 0.12 + 0.55 * SKY.winK + (useRoom.getState().lamp ? 0.2 * SKY.night : 0);
