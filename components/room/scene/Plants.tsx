"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { ParametricGeometry } from "three/addons/geometries/ParametricGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sound } from "../lib/audio";
import { clickable } from "../lib/interact";
import { soft } from "../lib/shapes";
import { canvasTexture, rng } from "../lib/textures";
import { frameRing } from "./Art";
import { lakePrint } from "./covers";
import { ROOM } from "./Room";

// The big plants in the room: an olive tree, a fiddle-leaf fig, a monstera by the desk and a rubber plant, and by the
// record player a tall monstera in a ribbed clay pot with ivy trailing down from the shelf above it. Trunks, branches,
// stems and vines are tapered tubes along curves; leaves are instanced, so there can be a lot of them. A click shakes
// any of them: it sways about the top of its soil, settles, and its leaves rustle.

type Item = { m: THREE.Matrix4; c?: THREE.Color };
function Instances({ geometry, material, items }: { geometry: THREE.BufferGeometry; material: THREE.Material; items: Item[] }) {
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((it, i) => {
      im.setMatrixAt(i, it.m);
      if (it.c) im.setColorAt(i, it.c);
    });
    im.castShadow = im.receiveShadow = true;
    return im;
  }, [geometry, material, items]);
  return <primitive object={mesh} />;
}

const soilMat = new THREE.MeshStandardMaterial({ color: "#3a2a1e", roughness: 1 });
/** an open pot with soil a little below the rim */
function Pot({ r, h, color, rough = 0.75 }: { r: number; h: number; color: string; rough?: number }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide }), [color, rough]);
  return (
    <group>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow material={mat}><cylinderGeometry args={[r, r * 0.82, h, 32, 1, true]} /></mesh>
      <mesh position={[0, 0.004, 0]} material={mat}><cylinderGeometry args={[r * 0.82, r * 0.82, 0.008, 32]} /></mesh>
      <mesh position={[0, h - 0.025, 0]} material={soilMat}><cylinderGeometry args={[r * 0.96, r * 0.96, 0.01, 32]} /></mesh>
    </group>
  );
}

/** a plant you can shake: a click sways what grows from the pot about the top of the soil, and it settles while the
 * leaves rustle. The pot is part of what you can click, but stays put. */
function Shaker({ label, soil, pot, children }: { label: string; soil: number; pot: ReactNode; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null), t = useRef(-1);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || t.current < 0) return;
    t.current += dt;
    const k = t.current, e = Math.exp(-k * 2.4);
    g.rotation.set(0.07 * e * Math.sin(k * 11), 0, 0.055 * e * Math.sin(k * 9 + 1));
    if (k > 3) {
      g.rotation.set(0, 0, 0);
      t.current = -1;
    }
  });
  const props = useMemo(() => clickable(label, (e) => {
    t.current = 0;
    // heard from where it stands
    const rel = new THREE.Vector3();
    ref.current?.getWorldPosition(rel);
    rel.sub(e.camera.position).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(e.camera.quaternion);
    sound.rustle(1, THREE.MathUtils.clamp(rel.dot(right) * 1.4, -0.9, 0.9), false);
  }), [label]);
  return (
    <group {...props}>
      {pot}
      <group position={[0, soil, 0]}>
        <group ref={ref}>
          <group position={[0, -soil, 0]}>{children}</group>
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------- leaves
/** a narrow, pointed leaf one unit long: an olive's, a tulip's */
function blade(width = 0.16) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(width, 0.25, width, 0.75, 0, 1);
  s.bezierCurveTo(-width, 0.75, -width, 0.25, 0, 0);
  return new THREE.ShapeGeometry(s, 6);
}

/** a fiddle-leaf fig's leaf, one unit long: a waist low down, a broad rounded top, cupped a little */
function fiddleLeaf() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.12, 0.02, 0.2, 0.2, 0.15, 0.42);
  s.bezierCurveTo(0.12, 0.55, 0.34, 0.62, 0.3, 0.85);
  s.bezierCurveTo(0.27, 1.0, 0.06, 1.02, 0, 0.97);
  s.bezierCurveTo(-0.06, 1.02, -0.27, 1.0, -0.3, 0.85);
  s.bezierCurveTo(-0.34, 0.62, -0.12, 0.55, -0.15, 0.42);
  s.bezierCurveTo(-0.2, 0.2, -0.12, 0.02, 0, 0);
  const g = new THREE.ShapeGeometry(s, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -p.getX(i) * p.getX(i) * 0.9 + p.getY(i) * 0.05);
  g.computeVertexNormals();
  return g;
}

const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];

// ---------------------------------------------------------------- trunks, branches and leaves
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** a tube along a smooth curve through `points`, tapering from r0 to r1: a trunk, a branch, a twig, a stem */
function taperedTube(points: THREE.Vector3[], r0: number, r1: number, segs = 12, radial = 7) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position, c = V(0, 0, 0), v = V(0, 0, 0);
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, c);
    const rad = r0 + (r1 - r0) * (i / segs);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(rad).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return g;
}

/** a leaf's matrix: its length along `dir`, `len` long, its face turned up toward the light as far as it can be */
function leafMatrix(at: THREE.Vector3, dir: THREE.Vector3, len: number, roll = 0) {
  const y = dir.clone().normalize();
  const z = UP.clone().addScaledVector(y, -UP.dot(y));
  if (z.lengthSq() < 1e-6) z.set(1, 0, 0);
  z.normalize();
  if (roll) z.applyAxisAngle(y, roll);
  const x = V(0, 0, 0).crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x.multiplyScalar(len), y.multiplyScalar(len), z.multiplyScalar(len)).setPosition(at);
}

/** pairs of leaves along a twig, angled forward toward its tip, each pair turned a little from the last; one at the tip */
function leavesAlong(curve: THREE.Curve<THREE.Vector3>, n: number, out: Item[], r: () => number, palette: THREE.Color[], len: [number, number], from = 0.2) {
  const leaf = (at: THREE.Vector3, dir: THREE.Vector3) =>
    out.push({ m: leafMatrix(at, dir, len[0] + r() * (len[1] - len[0]), (r() - 0.5) * 0.6), c: pick(r, palette).clone().offsetHSL(0, 0, (r() - 0.5) * 0.05) });
  for (let i = 0; i < n; i++) {
    const u = from + (1 - from) * (i / n), at = curve.getPointAt(u), t = curve.getTangentAt(u);
    const side = V(0, 0, 0).crossVectors(t, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(t, i * 1.1 + r() * 0.5);
    for (const sgn of [1, -1]) leaf(at, t.clone().multiplyScalar(0.8).addScaledVector(side, sgn * 0.9).add(V(0, 0.15, 0)));
  }
  leaf(curve.getPointAt(1), curve.getTangentAt(1).add(V(0, 0.1, 0)));
}

/** leaves a shade lighter underneath (olive leaves are silvery there, a rubber plant's reddish) */
function twoTone(m: THREE.MeshStandardMaterial, back: [number, number, number]) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      if (!gl_FrontFacing) diffuseColor.rgb *= vec3(${back.map((v) => v.toFixed(2)).join(", ")});`);
  };
  m.customProgramCacheKey = () => `two-tone-${back.join(",")}`;
  return m;
}

/** an oval leaf with a pointed tip, one unit long, folded a little along its midrib */
function ovalLeaf() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.3, 0.05, 0.34, 0.6, 0, 1);
  s.bezierCurveTo(-0.34, 0.6, -0.3, 0.05, 0, 0);
  const g = new THREE.ShapeGeometry(s, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * 0.25);
  g.computeVertexNormals();
  return g;
}

/** a monstera leaf, one unit long and as wide: a broad heart whose stalk joins a little in from the base, arching over
 * toward its tip and folded a touch along the midrib. Its outline, splits and holes are in its picture (monsteraSkin). */
function monsteraLeaf() {
  return new ParametricGeometry((u, v, out) => {
    const x = u - 0.5, y = v - 0.12;
    out.set(x, y, -Math.abs(x) * 0.2 - Math.pow(Math.max(0, v - 0.15), 2) * 0.32 + 0.025 * Math.sin(x * 11) * Math.abs(x));
  }, 12, 18);
}

/** a monstera leaf's picture, u across and v from the base of its lobes (0) to its tip (1): glossy green, darker toward
 * the edge, a pale midrib and ribs running out and forward from it, and between the ribs the splits that run in from
 * the edge and the holes along the midrib, cut away to nothing */
function monsteraSkin() {
  return canvasTexture(512, 512, (c, w, h) => {
    const X = (u: number) => u * w, Y = (v: number) => (1 - v) * h;
    const half = (v: number) => 0.47 * Math.pow(Math.sin(Math.PI * (0.18 + 0.82 * v)), 0.6);
    c.clearRect(0, 0, w, h);
    c.beginPath();
    for (let i = 0; i <= 80; i++) { const v = i / 80; c.lineTo(X(0.5 + half(v)), Y(v)); }
    for (let i = 80; i >= 0; i--) { const v = i / 80; c.lineTo(X(0.5 - half(v)), Y(v)); }
    c.closePath();
    const g = c.createLinearGradient(X(0), 0, X(1), 0);
    g.addColorStop(0, "#1c5229");
    g.addColorStop(0.5, "#2f7a3b");
    g.addColorStop(1, "#1c5229");
    c.fillStyle = g;
    c.fill();
    const r = rng(33);
    // the ribs, out from the midrib and forward toward the tip
    const ribs = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
    c.lineCap = "round";
    for (const v0 of ribs) for (const s of [-1, 1]) {
      const reach = half(v0 + 0.08);
      c.strokeStyle = "rgba(120,170,100,0.45)";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(X(0.5), Y(v0));
      c.quadraticCurveTo(X(0.5 + s * reach * 0.5), Y(v0 + 0.06), X(0.5 + s * reach * 0.98), Y(v0 + 0.13));
      c.stroke();
    }
    // a little gloss, in streaks along the blade
    for (let i = 0; i < 40; i++) {
      c.strokeStyle = `rgba(200,235,190,${(0.03 + r() * 0.05).toFixed(3)})`;
      c.lineWidth = 2 + r() * 6;
      const u = 0.5 + (r() - 0.5) * 0.7, v = 0.15 + r() * 0.7;
      c.beginPath();
      c.moveTo(X(u), Y(v));
      c.lineTo(X(u + (u - 0.5) * 0.15), Y(v + 0.06));
      c.stroke();
    }
    c.strokeStyle = "#8db872";
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(X(0.5), Y(0.12));
    c.quadraticCurveTo(X(0.505), Y(0.55), X(0.5), Y(0.97));
    c.stroke();
    // cut: the notch at the base between the lobes, the splits between the ribs, and the holes by the midrib
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = "#000";
    c.beginPath();
    c.moveTo(X(0.5), Y(0.125));
    c.quadraticCurveTo(X(0.46), Y(0.04), X(0.43), Y(-0.01));
    c.lineTo(X(0.57), Y(-0.01));
    c.quadraticCurveTo(X(0.54), Y(0.04), X(0.5), Y(0.125));
    c.fill();
    for (let k = 0; k < ribs.length - 1; k++) for (const s of [-1, 1]) {
      const v0 = (ribs[k] + ribs[k + 1]) / 2 + (r() - 0.5) * 0.015, edge = half(v0 + 0.09);
      const inner = 0.1 + r() * 0.06, wd = 0.012 + r() * 0.008;
      // a slot from the edge in toward the midrib, following the ribs' sweep, narrowing as it goes
      c.beginPath();
      c.moveTo(X(0.5 + s * (edge + 0.02)), Y(v0 + 0.13 + wd));
      c.quadraticCurveTo(X(0.5 + s * edge * 0.55), Y(v0 + 0.075 + wd), X(0.5 + s * inner), Y(v0 + 0.02));
      c.quadraticCurveTo(X(0.5 + s * edge * 0.55), Y(v0 + 0.07 - wd), X(0.5 + s * (edge + 0.02)), Y(v0 + 0.13 - wd * 1.6));
      c.closePath();
      c.fill();
      if (k > 0 && k < 5 && r() < 0.8) {
        c.beginPath();
        c.ellipse(X(0.5 + s * (0.055 + r() * 0.02)), Y(v0 - 0.005), w * 0.012, h * 0.026, s * 0.6, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalCompositeOperation = "source-over";
  }).texture;
}

// ---------------------------------------------------------------- an olive tree in the back-right corner
export function OliveTree() {
  const m = useMemo(() => ({
    bark: new THREE.MeshStandardMaterial({ color: "#7d7366", roughness: 0.95 }),
    leaf: twoTone(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.65, side: THREE.DoubleSide }), [1.45, 1.5, 1.4]),
  }), []);
  const { wood, leaves, geo } = useMemo(() => {
    const r = rng(91), tubes: THREE.BufferGeometry[] = [], leaves: Item[] = [];
    const silver = ["#5f7454", "#6b7f5c", "#56694d", "#73865f"].map((h) => new THREE.Color(h));
    // a trunk that leans and corrects itself, then opens into branches
    const trunk = [V(0, 0.36, 0), V(0.05, 0.62, 0.02), V(-0.01, 0.88, 0.05), V(0.04, 1.08, 0.02)];
    tubes.push(taperedTube(trunk, 0.036, 0.022, 14, 8));
    const fork = trunk[3];
    [V(-0.6, 1, 0.3), V(0.65, 1, -0.15), V(0.05, 1.1, 0.6), V(0.4, 0.75, 0.55), V(-0.35, 0.85, -0.5)].forEach((d0, k) => {
      const d = d0.normalize(), len = 0.42 + r() * 0.22;
      const start = k < 3 ? fork.clone() : V(0.02, 0.86 + k * 0.04, 0.04);
      const end = start.clone().addScaledVector(d, len).add(V(0, -0.05, 0));
      const mid = start.clone().lerp(end, 0.5).add(V((r() - 0.5) * 0.08, 0.06, (r() - 0.5) * 0.08));
      tubes.push(taperedTube([start, mid, end], 0.017, 0.005, 10, 6));
      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      leavesAlong(curve, 6, leaves, r, silver, [0.05, 0.07], 0.5);
      // twigs off the outer part, each with its leaves
      for (let j = 0; j < 4; j++) {
        const u = 0.4 + j * 0.15, at = curve.getPointAt(u), t = curve.getTangentAt(u);
        const td = t.multiplyScalar(0.7).add(V(r() - 0.5, 0.25 + r() * 0.4, r() - 0.5).normalize()).normalize(), tl = 0.13 + r() * 0.1;
        const twig = [at, at.clone().addScaledVector(td, tl * 0.55).add(V(0, 0.012, 0)), at.clone().addScaledVector(td, tl)];
        tubes.push(taperedTube(twig, 0.005, 0.0022, 6, 5));
        leavesAlong(new THREE.CatmullRomCurve3(twig), 5, leaves, r, silver, [0.045, 0.065], 0.2);
      }
    });
    return { wood: mergeGeometries(tubes)!, leaves, geo: blade(0.12) };
  }, []);
  return (
    <group position={[2.8, 0, 2.8]}>
      <Shaker label="OLIVE TREE · GIVE IT A SHAKE" soil={0.415} pot={<Pot r={0.21} h={0.44} color="#3b3e43" rough={0.85} />}>
        <mesh geometry={wood} castShadow receiveShadow material={m.bark} />
        <Instances geometry={geo} material={m.leaf} items={leaves} />
      </Shaker>
    </group>
  );
}

// ---------------------------------------------------------------- a fiddle-leaf fig by the left window
export function FiddleLeafFig() {
  const m = useMemo(() => ({
    trunk: new THREE.MeshStandardMaterial({ color: "#6b5a46", roughness: 0.85 }),
    leaf: twoTone(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.32, side: THREE.DoubleSide }), [1.25, 1.3, 1.15]),
  }), []);
  const { wood, leaves, geo } = useMemo(() => {
    const r = rng(17), leaves: Item[] = [];
    const pts = [V(0, 0.3, 0), V(0.05, 0.72, -0.02), V(-0.03, 1.18, 0.04), V(0.02, 1.64, 0)];
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let i = 0; i < 24; i++) {
      const u = 0.32 + (i / 23) * 0.68, at = curve.getPointAt(u), a = i * 2.4 + r() * 0.3, out = V(Math.cos(a), 0, Math.sin(a));
      // the big leaves lower down hold out and droop; the young ones at the top stand up
      const dir = out.clone().multiplyScalar(0.8).add(V(0, -0.1 + u * 1.1, 0));
      leaves.push({
        m: leafMatrix(at.clone().addScaledVector(out, 0.025), dir, 0.2 + (1 - u) * 0.1 + r() * 0.06, (r() - 0.5) * 0.5),
        c: new THREE.Color("#2f5b35").offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.06 + (u - 0.5) * 0.06),
      });
    }
    return { wood: taperedTube(pts, 0.022, 0.011, 16, 7), leaves, geo: fiddleLeaf() };
  }, []);
  return (
    <group position={[-2.85, 0, -0.1]}>
      <Shaker label="FIDDLE-LEAF FIG · GIVE IT A SHAKE" soil={0.335} pot={<Pot r={0.18} h={0.36} color="#e9e3d8" />}>
        <mesh geometry={wood} castShadow material={m.trunk} />
        <Instances geometry={geo} material={m.leaf} items={leaves} />
      </Shaker>
    </group>
  );
}

// ---------------------------------------------------------------- a monstera by the desk
export function Monstera() {
  const leafGeo = useMemo(monsteraLeaf, []);
  const m = useMemo(() => ({
    leaf: twoTone(new THREE.MeshStandardMaterial({ map: monsteraSkin(), alphaTest: 0.5, roughness: 0.36, side: THREE.DoubleSide }), [1.2, 1.25, 1.1]),
    stem: new THREE.MeshStandardMaterial({ color: "#4f7a3c", roughness: 0.6 }),
  }), []);
  // long stems arch out of the pot; each leaf hangs from its stem's end, tipped outward
  const { stems, leaves } = useMemo(() => {
    const r = rng(12), tubes: THREE.BufferGeometry[] = [], leaves: Item[] = [];
    for (let i = 0; i < 9; i++) {
      const yaw = (i / 9) * Math.PI * 2 + r() * 0.5, up = 0.55 + r() * 0.65, out = V(Math.sin(yaw), 0, Math.cos(yaw));
      const base = V(0, 0.3, 0).addScaledVector(out, 0.03);
      const tip = V(0, 0.35 + up * 0.55, 0).addScaledVector(out, up * 0.45);
      const mid = base.clone().lerp(tip, 0.5).add(V(0, 0.12, 0)).addScaledVector(out, -0.04);
      tubes.push(taperedTube([base, mid, tip], 0.009, 0.006, 10, 6));
      leaves.push({ m: leafMatrix(tip, out.clone().multiplyScalar(0.9).add(V(0, 0.2 - r() * 0.5, 0)), 0.32 + r() * 0.18, (r() - 0.5) * 0.4) });
    }
    return { stems: mergeGeometries(tubes)!, leaves };
  }, []);
  return (
    <group position={[-2.2, 0, -1.75]}>
      <Shaker label="MONSTERA · GIVE IT A SHAKE" soil={0.315} pot={<Pot r={0.19} h={0.34} color="#f0ece4" rough={0.35} />}>
        <mesh geometry={stems} castShadow material={m.stem} />
        <Instances geometry={leafGeo} material={m.leaf} items={leaves} />
      </Shaker>
    </group>
  );
}

// ---------------------------------------------------------------- a rubber plant in the front-right corner
export function RubberPlant() {
  const m = useMemo(() => ({
    stem: new THREE.MeshStandardMaterial({ color: "#5c4a35", roughness: 0.8 }),
    leaf: twoTone(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.22, side: THREE.DoubleSide }), [1.6, 1.2, 1.2]),
  }), []);
  // three stems that curve up and out, glossy dark oval leaves turning round each
  const { stems, leaves, geo } = useMemo(() => {
    const r = rng(52), tubes: THREE.BufferGeometry[] = [], leaves: Item[] = [];
    const greens = ["#24402a", "#2c4a31", "#203a26"].map((h) => new THREE.Color(h));
    [[0.04, 1.25, 0.03, 0.1], [-0.18, 1.0, 0.1, -0.2], [0.16, 0.85, -0.12, 0.15]].forEach(([dx, h, dz, bend], k) => {
      const pts = [V(0, 0.28, 0), V(dx * 0.4, 0.28 + (h - 0.28) * 0.45, dz * 0.4), V(dx + bend * 0.2, h, dz)];
      tubes.push(taperedTube(pts, 0.016 - k * 0.003, 0.008, 12, 6));
      const curve = new THREE.CatmullRomCurve3(pts), n = 9 - k * 2;
      for (let i = 0; i < n; i++) {
        const u = 0.35 + (i / (n - 1)) * 0.65, a = i * 2.3 + k;
        leaves.push({ m: leafMatrix(curve.getPointAt(u), V(Math.cos(a) * 0.85, 0.35 + u * 0.5, Math.sin(a) * 0.85), 0.17 + r() * 0.06, (r() - 0.5) * 0.5), c: pick(r, greens) });
      }
    });
    return { stems: mergeGeometries(tubes)!, leaves, geo: ovalLeaf() };
  }, []);
  return (
    <group position={[2.5, 0, -1.95]}>
      <Shaker label="RUBBER PLANT · GIVE IT A SHAKE" soil={0.295} pot={<Pot r={0.17} h={0.32} color="#b8663f" rough={0.85} />}>
        <mesh geometry={stems} castShadow material={m.stem} />
        <Instances geometry={geo} material={m.leaf} items={leaves} />
      </Shaker>
    </group>
  );
}

// ---------------------------------------------------------------- a tall monstera by the record player
/** where it stands: on the floor by the record player's left end (as you face it), a hand's width off the wall */
const BIG_MONSTERA = { x: -0.52, z: ROOM.z1 - 0.25 };
const BIG_POT = { r: 0.2, bottom: 0.155, h: 0.34 };

/** a ribbed clay pot, turned: a groove every 3.4 cm up its side, a rounded rim; the grooves a shade darker */
function ribbedPot(rTop: number, rBot: number, h: number) {
  const groove = (y: number) => Math.pow(Math.abs(Math.sin((y / 0.034) * Math.PI)), 8);
  const pts = [V(0, 0.004, 0), V(rBot - 0.012, 0.004, 0), V(rBot - 0.002, 0.01, 0)];
  const n = 180, top = h - 0.016;
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = 0.016 + t * (top - 0.016);
    pts.push(V(rBot + (rTop - rBot) * Math.pow(t, 0.85) - groove(y) * 0.0035, y, 0));
  }
  pts.push(V(rTop + 0.005, h - 0.01, 0), V(rTop + 0.006, h - 0.004, 0), V(rTop + 0.002, h, 0), V(rTop - 0.01, h, 0), V(rTop - 0.014, h - 0.012, 0), V(rTop - 0.02, h - 0.1, 0));
  const g = new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(q.x, q.y)), 72);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), k = 1 - 0.28 * groove(y) - (y > h - 0.02 ? 0 : 0.04 * Math.sin(y * 90));
    col.set([k, k, k], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

export function RecordMonstera() {
  const leafGeo = useMemo(monsteraLeaf, []);
  const m = useMemo(() => ({
    pot: new THREE.MeshStandardMaterial({ color: "#7c7064", roughness: 0.93, vertexColors: true }),
    leaf: twoTone(new THREE.MeshStandardMaterial({ map: monsteraSkin(), alphaTest: 0.5, roughness: 0.36, side: THREE.DoubleSide }), [1.2, 1.25, 1.1]),
    stem: new THREE.MeshStandardMaterial({ color: "#5d8a45", roughness: 0.55 }),
    stake: new THREE.MeshStandardMaterial({ color: "#b39a6b", roughness: 0.7 }),
    twine: new THREE.MeshStandardMaterial({ color: "#d2bc93", roughness: 0.95 }),
  }), []);
  const pot = useMemo(() => ribbedPot(BIG_POT.r, BIG_POT.bottom, BIG_POT.h), []);
  const { stems, leaves, stake, ties } = useMemo(() => {
    const r = rng(77), tubes: THREE.BufferGeometry[] = [], leaves: Item[] = [], soil = BIG_POT.h - 0.03;
    const greens = ["#ffffff", "#f0f6ec", "#e4eee0", "#f8fff2"].map((h) => new THREE.Color(h));
    // the stake, leaning a touch toward the wall, and the stems tied to it
    const stakeTop = V(0.015, 1.2, 0.03);
    const stake = taperedTube([V(0, soil - 0.08, 0), V(0.008, 0.7, 0.015), stakeTop], 0.0065, 0.005, 10, 6);
    const ties: THREE.Vector3[] = [V(0.009, 0.72, 0.016), V(0.013, 0.98, 0.025)];
    /** a stem from the soil to `tip`, rising first and then bending out; its leaf hangs from the end */
    const stem = (tip: THREE.Vector3, out: THREE.Vector3, len: number, rise: number, droop: number, young = false) => {
      const base = V(0, soil, 0).addScaledVector(out, 0.025 + r() * 0.02);
      const mid = V(base.x + (tip.x - base.x) * 0.35, base.y + (tip.y - base.y) * (0.55 + rise), base.z + (tip.z - base.z) * 0.35);
      tubes.push(taperedTube([base, mid, tip], 0.0085, 0.0052, 14, 7));
      const dir = out.clone().multiplyScalar(0.9).add(V(0, droop, 0));
      leaves.push({ m: leafMatrix(tip, dir, len, (r() - 0.5) * 0.5), c: pick(r, greens).clone().offsetHSL(0, 0, young ? 0.05 : (r() - 0.5) * 0.04) });
    };
    // four tall ones up the stake, their leaves turning out into the room
    [[-0.55, 1.1, 0.44], [0.25, 1.15, 0.47], [0.85, 1.02, 0.44], [-0.15, 0.94, 0.36]].forEach(([a, y, len], k) => {
      const out = V(Math.sin(a), 0, -Math.cos(a));
      const tip = V(0.012, y, 0.02).addScaledVector(out, 0.07 + k * 0.02);
      stem(tip, out, len, 0.3, -0.75 - r() * 0.35, k === 3);
    });
    // the rest arch out and down all round the front, two reaching over the end of the record player's stand
    [[-1.45, 0.4, 0.66, 0.38], [-1.05, 0.44, 0.84, 0.44], [-0.7, 0.34, 0.74, 0.4], [-0.3, 0.28, 0.9, 0.42], [0.15, 0.3, 0.8, 0.41],
      [0.55, 0.34, 0.92, 0.44], [1.0, 0.36, 0.88, 0.4], [1.3, 0.38, 0.94, 0.38], [1.5, 0.32, 0.76, 0.35]].forEach(([a, reach, y, len]) => {
      const out = V(Math.sin(a), 0, -Math.cos(a));
      const tip = V(0, y + (r() - 0.5) * 0.06, 0).addScaledVector(out, reach + (r() - 0.5) * 0.05);
      stem(tip, out, len + (r() - 0.5) * 0.05, 0.15, -0.85 - r() * 0.45);
    });
    return { stems: mergeGeometries(tubes)!, leaves, stake, ties };
  }, []);
  return (
    <group position={[BIG_MONSTERA.x, 0, BIG_MONSTERA.z]}>
      <Shaker label="MONSTERA · GIVE IT A SHAKE" soil={BIG_POT.h - 0.03} pot={(
        <group>
          <mesh geometry={pot} castShadow receiveShadow material={m.pot} />
          <mesh position={[0, BIG_POT.h - 0.03, 0]} rotation-x={-Math.PI / 2} receiveShadow material={soilMat}><circleGeometry args={[BIG_POT.r - 0.012, 40]} /></mesh>
        </group>
      )}>
        <mesh geometry={stake} castShadow material={m.stake} />
        {ties.map((t, i) => (
          <mesh key={i} position={t} rotation-x={Math.PI / 2 + 0.2} material={m.twine}><torusGeometry args={[0.016, 0.0018, 6, 18]} /></mesh>
        ))}
        <mesh geometry={stems} castShadow receiveShadow material={m.stem} />
        <Instances geometry={leafGeo} material={m.leaf} items={leaves} />
      </Shaker>
    </group>
  );
}

// ---------------------------------------------------------------- the shelf over it, and the ivy trailing down
/** an oak shelf on two bracketed arms, on the back wall to the left of the record sleeves (as you face it) */
const SHELF = { x: -0.615, y: 1.45, len: 0.67, d: 0.18, t: 0.025 };

/** an English ivy leaf, one unit long: five pointed lobes, a heart at the base; the outline the leaf's map is drawn to */
const IVY_EDGE: [number, number][] = [[0, 0.07], [0.13, -0.02], [0.31, 0.02], [0.47, 0.15], [0.37, 0.27], [0.53, 0.5], [0.33, 0.59], [0.25, 0.77], [0.06, 0.97], [0, 1]];
const ivyOutline = (scale = 1, jitter = 0, seed = 1) => {
  const r = rng(seed), cx = 0, cy = 0.45;
  const right = IVY_EDGE.map(([x, y]) => new THREE.Vector2(cx + (x - cx) * scale + (r() - 0.5) * jitter, cy + (y - cy) * scale + (r() - 0.5) * jitter));
  const left = [...right].reverse().slice(1).map((v) => new THREE.Vector2(-v.x, v.y));
  return [...right, ...left];
};
const ivyUV = (x: number, y: number) => [(x + 0.56) / 1.12, (y + 0.06) / 1.12] as const;
function ivyLeaf() {
  const shape = new THREE.Shape();
  shape.splineThru(ivyOutline());
  const g = new THREE.ShapeGeometry(shape, 6);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    uv.setXY(i, ...ivyUV(x, y));
    // cupped a little along the midrib, the lobes' tips lifting
    p.setZ(i, -Math.abs(x) * 0.18 + x * x * 0.25);
  }
  g.computeVertexNormals();
  return g;
}
/** a variegated ivy's skin: grey-green in the middle, mottled, with a cream margin and pale veins */
function ivySkin() {
  return canvasTexture(128, 128, (c, w, h) => {
    const to = (x: number, y: number) => { const [u, v] = ivyUV(x, y); return [u * w, (1 - v) * h] as const; };
    const path = (pts: THREE.Vector2[]) => {
      c.beginPath();
      pts.forEach((q, i) => { const [x, y] = to(q.x, q.y); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      c.closePath();
    };
    c.fillStyle = "#d9d7b4";
    c.fillRect(0, 0, w, h);
    path(ivyOutline(0.84, 0.05, 3));
    c.fillStyle = "#4b6a3d";
    c.fill();
    const r = rng(8);
    for (let i = 0; i < 26; i++) {
      const [x, y] = to((r() - 0.5) * 0.6, 0.15 + r() * 0.65);
      c.fillStyle = r() < 0.6 ? "rgba(50,78,42,0.55)" : "rgba(140,160,110,0.3)";
      c.beginPath();
      c.ellipse(x, y, 4 + r() * 8, 3 + r() * 6, r() * 3, 0, Math.PI * 2);
      c.fill();
    }
    path(ivyOutline(0.84, 0.05, 3));
    c.strokeStyle = "rgba(190,200,150,0.55)";
    c.lineWidth = 3;
    c.stroke();
    c.strokeStyle = "rgba(226,230,200,0.85)";
    c.lineWidth = 1.6;
    for (const [x, y] of [[0, 0.98], [0.5, 0.5], [-0.5, 0.5], [0.44, 0.15], [-0.44, 0.15]]) {
      const [x0, y0] = to(0, 0.08), [x1, y1] = to(x * 0.9, y * 0.95);
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
  }).texture;
}

/** a white glazed pot on its saucer */
const IVY_POT = [[0, 0.008], [0.046, 0.008], [0.05, 0.013], [0.057, 0.1], [0.061, 0.104], [0.061, 0.11], [0.056, 0.11], [0.053, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
const IVY_SAUCER = [[0, 0], [0.066, 0], [0.071, 0.003], [0.074, 0.012], [0.07, 0.013], [0.066, 0.005], [0, 0.005]].map(([x, y]) => new THREE.Vector2(x, y));

export function IvyShelf() {
  // in the shelf's own frame: x along it (to the right as you face it), y up from its top, z out of the wall
  const POT_X = -0.215;
  const m = useMemo(() => {
    const print = canvasTexture(256, 320, lakePrint);
    return {
      oak: new THREE.MeshStandardMaterial({ color: "#b4855a", roughness: 0.58 }),
      pot: new THREE.MeshStandardMaterial({ color: "#f3f1ec", roughness: 0.22 }),
      soil: new THREE.MeshStandardMaterial({ color: "#2b1d14", roughness: 1 }),
      vine: new THREE.MeshStandardMaterial({ color: "#6a6a3c", roughness: 0.7 }),
      leaf: new THREE.MeshStandardMaterial({ map: ivySkin(), roughness: 0.48, side: THREE.DoubleSide }),
      frame: new THREE.MeshStandardMaterial({ color: "#b98a5a", roughness: 0.6 }),
      mat: new THREE.MeshStandardMaterial({ color: "#f6f2ea", roughness: 0.95 }),
      print: new THREE.MeshStandardMaterial({ map: print.texture, roughness: 0.85, emissive: "#ffffff", emissiveMap: print.texture, emissiveIntensity: 0.12 }),
      jar: new THREE.MeshStandardMaterial({ color: "#7a3d12", roughness: 0.18, transparent: true, opacity: 0.88 }),
      cork: new THREE.MeshStandardMaterial({ color: "#c4a074", roughness: 0.9 }),
    };
  }, []);
  const g = useMemo(() => ({
    leaf: ivyLeaf(),
    pot: new THREE.LatheGeometry(IVY_POT, 36),
    saucer: new THREE.LatheGeometry(IVY_SAUCER, 36),
    frame: frameRing(0.14, 0.17, 0.014, 0.018, 0.002),
    brace: (() => {
      const a = V(0, -0.15, -SHELF.d / 2 + 0.022), b = V(0, -0.036, SHELF.d / 2 - 0.045), dir = b.clone().sub(a);
      const box = new THREE.BoxGeometry(0.02, 0.016, dir.length());
      box.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize()));
      return box.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    })(),
  }), []);

  // the vines and their leaves, built in the pot's frame (its base on the shelf, at POT_X)
  const { vines, leaves } = useMemo(() => {
    const r = rng(64), tubes: THREE.BufferGeometry[] = [];
    const leaves: { p: THREE.Vector3; q: THREE.Quaternion; s: number; c: THREE.Color }[] = [];
    const tints = ["#d6dec8", "#c8d3ba", "#dfe5d2", "#bfcbb0"].map((h) => new THREE.Color(h));
    const orient = (tip: THREE.Vector3, face: THREE.Vector3) => {
      const y = tip.clone().normalize(), z = face.clone().addScaledVector(y, -face.dot(y)).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
    };
    const leafAt = (node: THREE.Vector3, tip: THREE.Vector3, face: THREE.Vector3, size: number) => {
      const base = node.clone().addScaledVector(face.clone().normalize(), 0.008).addScaledVector(tip.clone().normalize(), 0.006);
      tubes.push(new THREE.TubeGeometry(new THREE.LineCurve3(node, base), 1, 0.0009, 3, false));
      leaves.push({ p: base, q: orient(tip, face), s: size, c: pick(r, tints) });
    };
    const soilY = 0.1;
    // the crown: leaves on short stalks spilling over the rim
    for (let i = 0; i < 30; i++) {
      const a = r() * Math.PI * 2, out = V(Math.cos(a), 0, Math.sin(a)), d = 0.02 + r() * 0.04;
      const node = V(out.x * d, soilY + 0.01 + r() * 0.05, out.z * d);
      leafAt(node, out.clone().setY(0.3 + r() * 0.9), V(0, 1, 0).addScaledVector(out, 0.6), 0.05 + r() * 0.025);
    }
    // the vines: out over the rim, along the shelf to its front or its end, over the edge and down, swaying a little
    const FRONT = SHELF.d / 2, END = -SHELF.len / 2 - POT_X;
    const plan: [number, number, number][] = [
      // [where it leaves the shelf: x along the front edge, or "end" as NaN with z across the end], how far it hangs
      [-0.1, 0, 0.38], [-0.02, 0, 0.82], [0.09, 0, 0.5], [0.21, 0, 0.95], [0.34, 0, 0.42], [0.47, 0, 0.24],
      [NaN, 0.05, 1.1], [NaN, -0.04, 0.62], [NaN, 0.02, 0.86], [NaN, 0.08, 0.44],
    ];
    plan.forEach(([fx, ez, drop0], v) => {
      const end = Number.isNaN(fx);
      const edge = end ? V(END, 0, ez) : V(fx, 0, FRONT);
      const out = end ? V(-1, 0, 0) : V(0, 0, 1), side = end ? V(0, 0, 1) : V(1, 0, 0);
      const flat = edge.clone().setY(0);
      const toward = flat.clone().normalize();
      const pts = [V(0, soilY, 0).addScaledVector(toward, 0.02), V(0, 0.125, 0).addScaledVector(toward, 0.065), V(0, 0.07, 0).addScaledVector(toward, 0.08), V(0, 0.008, 0).addScaledVector(toward, 0.095)];
      if (flat.length() > 0.14) pts.push(flat.clone().addScaledVector(out, -0.015).setY(0.006));
      pts.push(flat.clone().addScaledVector(out, 0.006).setY(-0.008));
      const drop = drop0 * (0.9 + r() * 0.2), n = Math.max(4, Math.round(drop / 0.05));
      const ph = [r() * 6.3, r() * 6.3, r() * 6.3], swing = 0.03 + r() * 0.05, lean = (r() - 0.5) * 0.12, away = 0.01 + r() * 0.05;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const wander = Math.sin(t * 2.6 + ph[0]) * swing * t + Math.sin(t * 6.1 + ph[1]) * 0.012 + lean * t;
        pts.push(flat.clone().addScaledVector(out, 0.012 + away * Math.sin(t * 1.4) + Math.sin(t * 4.3 + ph[2]) * 0.01).addScaledVector(side, wander).setY(-0.012 - drop * t));
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
      tubes.push(new THREE.TubeGeometry(curve, 120, 0.0013, 4, false));
      const len = curve.getLength(), count = Math.max(5, Math.round(len / 0.042));
      for (let k = 0; k < count; k++) {
        const u = 0.1 + (0.88 * (k + 0.3 + r() * 0.4)) / count, p = curve.getPointAt(u), tan = curve.getTangentAt(u);
        const lr = k % 2 ? 1 : -1, hanging = p.y < -0.02, young = Math.pow(u, 2.2);
        const jit = V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.7);
        const tip = hanging ? V(0, -0.75, 0).addScaledVector(out, 0.55).addScaledVector(side, lr * (0.5 + r() * 0.5)).add(jit) : tan.clone().setY(0.25).addScaledVector(side, lr * 0.8).add(jit);
        const face = hanging ? out.clone().add(V(0, 0.3, 0)).addScaledVector(side, lr * 0.45).add(jit.multiplyScalar(0.6)) : V(0, 1, 0).addScaledVector(side, lr * 0.2);
        leafAt(p.clone().addScaledVector(side, lr * 0.004), tip, face, (0.07 - young * 0.028) * (0.8 + r() * 0.4));
      }
    });
    return { vines: mergeGeometries(tubes)!, leaves };
  }, []);

  // a slow flutter, and a rustle when it's clicked
  const ref = useRef<THREE.InstancedMesh>(null), rustle = useRef(0);
  const tmp = useMemo(() => ({ q: new THREE.Quaternion(), w: new THREE.Quaternion(), e: new THREE.Euler(), m: new THREE.Matrix4(), s: new THREE.Vector3() }), []);
  useFrame(({ clock }, dt) => {
    const im = ref.current;
    if (!im) return;
    rustle.current = Math.max(0, rustle.current - dt * 0.8);
    const T = clock.elapsedTime, amp = 0.03 + rustle.current * 0.2;
    leaves.forEach((l, i) => {
      const w = T * (1.3 + (i % 7) * 0.21) + i;
      tmp.q.copy(l.q).multiply(tmp.w.setFromEuler(tmp.e.set(Math.sin(w) * amp, 0, Math.sin(w * 0.7 + 1) * amp)));
      im.setMatrixAt(i, tmp.m.compose(l.p, tmp.q, tmp.s.setScalar(l.s)));
    });
    im.instanceMatrix.needsUpdate = true;
  });
  const leafMesh = useMemo(() => {
    const im = new THREE.InstancedMesh(g.leaf, m.leaf, leaves.length);
    leaves.forEach((l, i) => {
      im.setMatrixAt(i, new THREE.Matrix4().compose(l.p, l.q, new THREE.Vector3().setScalar(l.s)));
      im.setColorAt(i, l.c);
    });
    im.castShadow = true;
    return im;
  }, [g.leaf, m.leaf, leaves]);

  return (
    <group position={[SHELF.x, SHELF.y, ROOM.z1 - SHELF.d / 2]} rotation-y={Math.PI}>
      <mesh position={[0, -SHELF.t / 2, 0]} castShadow receiveShadow material={m.oak}><primitive object={soft(SHELF.len, SHELF.t, SHELF.d, 0.004)} attach="geometry" /></mesh>
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * (SHELF.len / 2 - 0.09), 0, 0]}>
          <mesh position={[0, -SHELF.t - 0.08, -SHELF.d / 2 + 0.011]} castShadow material={m.oak}><primitive object={soft(0.02, 0.16, 0.022, 0.003)} attach="geometry" /></mesh>
          <mesh position={[0, -SHELF.t - 0.011, -0.012]} castShadow material={m.oak}><primitive object={soft(0.02, 0.022, SHELF.d - 0.05, 0.003)} attach="geometry" /></mesh>
          <mesh geometry={g.brace} castShadow material={m.oak} />
        </group>
      ))}
      {/* a small print leaning on the wall, and an amber jar */}
      <group position={[0.18, 0, -SHELF.d / 2 + 0.03]} rotation-x={-0.17}>
        <group position={[0, 0.1, 0]}>
          <mesh geometry={g.frame} castShadow material={m.frame} />
          <mesh position={[0, 0, -0.003]} material={m.mat}><planeGeometry args={[0.14, 0.17]} /></mesh>
          <mesh position={[0, 0, -0.002]} material={m.print}><planeGeometry args={[0.11, 0.14]} /></mesh>
        </group>
      </group>
      <group position={[0.03, 0, -0.01]}>
        <mesh position={[0, 0.037, 0]} castShadow material={m.jar}><cylinderGeometry args={[0.027, 0.028, 0.074, 24]} /></mesh>
        <mesh position={[0, 0.08, 0]} material={m.cork}><cylinderGeometry args={[0.019, 0.017, 0.016, 16]} /></mesh>
      </group>
      {/* the ivy */}
      <group position={[POT_X, 0, 0]} {...clickable("IVY · RUSTLE", () => { rustle.current = 1; })}>
        <mesh geometry={g.saucer} castShadow receiveShadow material={m.pot} />
        <mesh geometry={g.pot} castShadow receiveShadow material={m.pot} />
        <mesh position={[0, 0.1, 0]} rotation-x={-Math.PI / 2} material={m.soil}><circleGeometry args={[0.054, 28]} /></mesh>
        <mesh geometry={vines} castShadow material={m.vine} />
        <primitive ref={ref} object={leafMesh} />
      </group>
    </group>
  );
}
