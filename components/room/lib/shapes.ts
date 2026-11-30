import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Everything in the room has softened edges, the way real furniture, books and trim do.

const boxes = new Map<string, RoundedBoxGeometry>();

/** a box with rounded edges: the radius follows the box's thinnest side, up to `max`. Shared, so don't dispose it. */
export function soft(w: number, h: number, d: number, max = 0.03) {
  const r = Math.min(max, Math.min(w, h, d) * 0.3);
  const key = `${w}|${h}|${d}|${r}`;
  let g = boxes.get(key);
  if (!g) boxes.set(key, (g = new RoundedBoxGeometry(w, h, d, 3, r)));
  return g;
}

/** a rectangle w × h centred on the origin, its corners rounded to r (the bottom two to rBottom, 0 for square) */
export function roundedRect(w: number, h: number, r: number, rBottom = r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + rBottom, -y);
  s.lineTo(x - rBottom, -y);
  if (rBottom > 0) s.absarc(x - rBottom, -y + rBottom, rBottom, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + rBottom);
  if (rBottom > 0) s.absarc(-x + rBottom, -y + rBottom, rBottom, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

/** a flat rounded rectangle facing +z with its texture spread across it (u and v 0 to 1), for a screen with round
 * corners */
export function roundedPanel(w: number, h: number, r: number) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), 12);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  uv.needsUpdate = true;
  return g;
}

/** a slab with a rounded-rectangle face: w × h, d thick (along z, from -d/2 to d/2), its rim rounded by `edge` */
export function slab(w: number, h: number, d: number, r: number, edge: number) {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * edge, h - 2 * edge, Math.max(0.0005, r - edge)), {
    depth: d - 2 * edge, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 3, curveSegments: 12,
  });
  g.translate(0, 0, -(d - 2 * edge) / 2);
  return g;
}

/** a bent slat, like a plywood chair back: an arc `span` radians wide on radius `r`, `t` thick, `h` tall, standing
 * upright and bulging toward +z */
export function curvedSlat(r: number, t: number, span: number, h: number) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r + t, -span / 2, span / 2, false);
  s.absarc(0, 0, r, span / 2, -span / 2, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h, curveSegments: 28, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 3 });
  g.translate(0, 0, -h / 2);
  g.rotateX(-Math.PI / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}
