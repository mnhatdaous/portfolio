"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { sound } from "../lib/audio";
import { clickable } from "../lib/interact";
import { useOccasions } from "../lib/occasions";
import { soft } from "../lib/shapes";
import { SKY } from "../lib/sky";
import { canvasTexture, rng } from "../lib/textures";
import { DOOR, ROOM } from "./Room";
import { foliage, needleTexture, spruceBranches, spruceCore } from "./Trees";

// What the room puts out for the year's occasions (lib/occasions keeps the dates). For Christmas, from the first of
// December to Epiphany: a Norway spruce in a woven basket by the right-hand window, warm fairy lights twinkling in it
// and glass baubles, a gold star on top, presents under it, and a wreath on the door.

export default function Occasions() {
  const on = useOccasions();
  return <>{on.has("christmas") && <Christmas />}</>;
}

// ---------------------------------------------------------------- Christmas
/** the tree: where it stands, how tall it is (the spruce it's drawn from is one unit tall) and how much fuller */
const TREE = { x: 2.6, z: -0.05, h: 1.85, spread: 1.75, sink: 0.16 };
const BASKET = { r: 0.24, h: 0.28 };
/** how far the branches reach at height y above the trunk's foot, as the spruce's tiers do */
const reach = (y: number) => {
  const t = THREE.MathUtils.clamp((y / TREE.h - 0.12) / 0.78, 0, 1);
  return (0.15 * Math.pow(1 - t, 1.05) + 0.02) * TREE.h * TREE.spread;
};

/** a woven seagrass basket's side: rows of slanted stitches, alternating */
function weave() {
  return canvasTexture(256, 128, (c, w, h) => {
    c.fillStyle = "#a88457";
    c.fillRect(0, 0, w, h);
    const rows = 10, r = rng(4);
    for (let j = 0; j < rows; j++) {
      const y = (j / rows) * h, rh = h / rows;
      for (let i = 0; i < 24; i++) {
        const x = (i / 24) * w + (j % 2 ? w / 48 : 0);
        const l = 150 + r() * 50;
        c.fillStyle = `rgb(${l + 30},${l + 5},${l - 45})`;
        c.beginPath();
        c.ellipse(x, y + rh / 2, w / 48, rh * 0.42, j % 2 ? 0.5 : -0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = "rgba(70,45,20,0.35)";
      c.fillRect(0, y, w, 1.5);
    }
  }).texture;
}

/** wrapping paper, by name */
function wrap(kind: number) {
  return canvasTexture(256, 256, (c, w, h) => {
    const r = rng(30 + kind);
    const bg = ["#a5192b", "#1f4a36", "#b08a5c", "#f3efe6", "#1d2b4a"][kind];
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    if (kind === 0) {
      c.fillStyle = "rgba(255,255,255,0.75)";
      for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 3, h);
    } else if (kind === 1) {
      c.fillStyle = "#d6ad4c";
      for (let y = 8; y < h; y += 22) for (let x = (y / 22) % 2 ? 8 : 19; x < w; x += 22) { c.beginPath(); c.arc(x, y, 3.2, 0, Math.PI * 2); c.fill(); }
    } else if (kind === 2) {
      c.fillStyle = "rgba(255,255,255,0.8)";
      for (let i = 0; i < 40; i++) {
        const x = r() * w, y = r() * h, s = 4 + r() * 3;
        c.beginPath();
        for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? s * 0.45 : s; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        c.fill();
      }
    } else if (kind === 3) {
      c.strokeStyle = "#c1272d";
      c.lineWidth = 9;
      for (let x = -h; x < w; x += 28) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + h, 0); c.stroke(); }
    } else {
      c.strokeStyle = "#d8b35c";
      c.lineWidth = 1.6;
      for (let i = 0; i < 26; i++) {
        const x = r() * w, y = r() * h, s = 5 + r() * 4;
        for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; c.beginPath(); c.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s); c.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); c.stroke(); }
      }
    }
  }).texture;
}

/** a five-pointed star, flat and a little thick */
function starGeometry(R: number) {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k / 10) * Math.PI * 2, rr = k % 2 ? R * 0.42 : R;
    if (k) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
  return g.translate(0, 0, -0.006);
}

/** the presents: size, where (from the tree's foot), the paper, the ribbon's colour, turned how much */
const GIFTS: { s: [number, number, number]; p: [number, number, number]; paper: number; ribbon: string; turn: number }[] = [
  { s: [0.32, 0.2, 0.26], p: [-0.5, 0, 0.12], paper: 0, ribbon: "#e9d6a0", turn: 0.3 },
  { s: [0.15, 0.1, 0.15], p: [-0.5, 0.2, 0.12], paper: 4, ribbon: "#c1272d", turn: 0.8 },
  { s: [0.22, 0.16, 0.22], p: [-0.38, 0, -0.32], paper: 1, ribbon: "#c1272d", turn: -0.4 },
  { s: [0.26, 0.12, 0.2], p: [-0.62, 0, 0.5], paper: 2, ribbon: "#f4efe4", turn: 0.9 },
  { s: [0.18, 0.18, 0.18], p: [-0.18, 0, 0.5], paper: 3, ribbon: "#2b6a45", turn: -0.2 },
];

function Christmas() {
  const lightsOn = useRef(true);
  const g = useMemo(() => {
    const r = rng(1225), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    // the fairy lights: a string wound round the tree eight times, the bulbs among the branches' ends
    const bulbs: THREE.Vector3[] = [];
    for (let i = 0; i < 190; i++) {
      const u = i / 190, t = 1 - Math.sqrt(1 - u), y = (0.14 + 0.76 * t) * TREE.h, a = t * Math.PI * 2 * 8 + (r() - 0.5) * 0.3;
      const rad = reach(y) * (0.82 + r() * 0.12);
      bulbs.push(V(Math.cos(a) * rad, y + (r() - 0.5) * 0.03, Math.sin(a) * rad));
    }
    // the baubles, hung near the branches' tips
    const baubles: { p: THREE.Vector3; s: number; c: THREE.Color }[] = [];
    const glass = ["#9e1b2a", "#c8a03c", "#1e4d3a", "#d5d8de", "#7a1a2a", "#b8862e"].map((h) => new THREE.Color(h));
    for (let i = 0; i < 46; i++) {
      const t = 0.04 + r() * 0.86, y = (0.14 + 0.76 * t) * TREE.h, a = r() * Math.PI * 2;
      const rad = reach(y) * (0.9 + r() * 0.06);
      baubles.push({ p: V(Math.cos(a) * rad, y - 0.03, Math.sin(a) * rad), s: 0.026 + r() * 0.016 * (1.2 - t), c: glass[Math.floor(r() * glass.length)] });
    }
    const basket = new THREE.LatheGeometry([[0, 0.006], [0.19, 0.006], [0.2, 0.02], [0.228, BASKET.h - 0.02], [0.242, BASKET.h - 0.006], [0.24, BASKET.h], [0.226, BASKET.h], [0.215, BASKET.h - 0.04]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
    return { bulbs, baubles, basket, core: spruceCore(15), branches: spruceBranches(25), star: starGeometry(0.075) };
  }, []);

  const m = useMemo(() => ({
    core: foliage(0, 3, undefined, false),
    branches: foliage(0, 3, needleTexture(9), false),
    bulb: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
    glass: new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.12, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.05 }),
    cap: new THREE.MeshStandardMaterial({ color: "#c9a24a", roughness: 0.3, metalness: 0.9 }),
    star: new THREE.MeshStandardMaterial({ color: "#e2b54d", roughness: 0.25, metalness: 0.85, emissive: new THREE.Color("#ffcf6a"), emissiveIntensity: 0.5 }),
    basket: new THREE.MeshStandardMaterial({ map: weave(), roughness: 0.95 }),
    papers: [0, 1, 2, 3, 4].map((k) => new THREE.MeshStandardMaterial({ map: wrap(k), roughness: 0.6 })),
    ribbons: new Map<string, THREE.Material>(),
  }), []);
  const ribbon = (c: string) => {
    let mat = m.ribbons.get(c);
    if (!mat) m.ribbons.set(c, (mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.15 })));
    return mat;
  };

  const meshes = useMemo(() => {
    const tree = new THREE.Matrix4().compose(new THREE.Vector3(0, BASKET.h - TREE.sink, 0), new THREE.Quaternion(), new THREE.Vector3(TREE.h * TREE.spread, TREE.h, TREE.h * TREE.spread));
    const green = new THREE.Color("#46774f");
    const core = new THREE.InstancedMesh(g.core, m.core, 1), branches = new THREE.InstancedMesh(g.branches, m.branches, 1);
    for (const im of [core, branches]) {
      im.setMatrixAt(0, tree);
      im.setColorAt(0, green);
      im.castShadow = im.receiveShadow = true;
    }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 8, 6), m.bulb, g.bulbs.length);
    const baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), m.glass, g.baubles.length);
    const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10), m.cap, g.baubles.length);
    const o = new THREE.Object3D(), foot = BASKET.h - TREE.sink;
    g.bulbs.forEach((p, i) => { o.position.set(p.x, p.y + foot, p.z); o.scale.setScalar(1); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color("#ffd49a")); });
    g.baubles.forEach((b, i) => {
      o.position.set(b.p.x, b.p.y + foot, b.p.z);
      o.scale.setScalar(b.s);
      o.updateMatrix();
      baubles.setMatrixAt(i, o.matrix);
      baubles.setColorAt(i, b.c);
      o.position.y += b.s * 1.05;
      o.updateMatrix();
      caps.setMatrixAt(i, o.matrix);
    });
    baubles.castShadow = true;
    return { core, branches, bulbs, baubles, caps };
  }, [g, m]);

  // the lights twinkle, each at its own pace, and glow into the room as it gets dark; a click switches them
  const light = useRef<THREE.PointLight>(null);
  const phase = useMemo(() => g.bulbs.map((_, i) => [((i * 7919) % 100) / 16, 0.6 + ((i * 104729) % 100) / 60] as const), [g.bulbs]);
  const warm = useMemo(() => new THREE.Color("#ffd49a"), []), tmp = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const T = clock.elapsedTime, on = lightsOn.current ? 1 : 0, dark = SKY.night;
    phase.forEach(([p, s], i) => {
      const k = on * (1.4 + 0.9 * dark) * (0.75 + 0.35 * Math.sin(T * s + p) + 0.15 * Math.sin(T * s * 2.7 + p * 3));
      meshes.bulbs.setColorAt(i, tmp.copy(warm).multiplyScalar(Math.max(0.05, k)));
    });
    if (meshes.bulbs.instanceColor) meshes.bulbs.instanceColor.needsUpdate = true;
    if (light.current) light.current.intensity = on * (0.15 + 1.7 * dark);
    m.star.emissiveIntensity = 0.25 + on * (0.35 + 0.8 * dark);
  });
  const label = () => (lightsOn.current ? "CHRISTMAS TREE · LIGHTS OFF" : "CHRISTMAS TREE · LIGHTS ON");

  return (
    <group>
      <group position={[TREE.x, 0, TREE.z]} {...clickable(label, () => { lightsOn.current = !lightsOn.current; sound.click(); })}>
        <mesh geometry={g.basket} castShadow receiveShadow material={m.basket} />
        <mesh position={[0, BASKET.h - 0.03, 0]} rotation-x={-Math.PI / 2} material={m.basket}><circleGeometry args={[0.216, 40]} /></mesh>
        <primitive object={meshes.core} />
        <primitive object={meshes.branches} />
        <primitive object={meshes.bulbs} />
        <primitive object={meshes.baubles} />
        <primitive object={meshes.caps} />
        <mesh geometry={g.star} position={[0, BASKET.h - TREE.sink + TREE.h * 1.02 + 0.05, 0]} rotation-y={-Math.PI / 2 + 0.5} castShadow material={m.star} />
        <pointLight ref={light} position={[-0.8, 1.15, 0.05]} color="#ffc47a" intensity={0} distance={4.5} decay={2} />
        {GIFTS.map((b, i) => (
          <group key={i} position={[b.p[0], b.p[1] + b.s[1] / 2, b.p[2]]} rotation-y={b.turn}>
            <mesh castShadow receiveShadow material={m.papers[b.paper]}><primitive object={soft(b.s[0], b.s[1], b.s[2], 0.006)} attach="geometry" /></mesh>
            {/* the ribbon, both ways round, and its bow */}
            <mesh material={ribbon(b.ribbon)}><boxGeometry args={[b.s[0] + 0.004, b.s[1] + 0.004, 0.024]} /></mesh>
            <mesh material={ribbon(b.ribbon)}><boxGeometry args={[0.024, b.s[1] + 0.004, b.s[2] + 0.004]} /></mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * 0.022, b.s[1] / 2 + 0.016, 0]} rotation={[Math.PI / 2, 0, s * 0.5]} scale={[1, 1, 0.55]} castShadow material={ribbon(b.ribbon)}>
                <torusGeometry args={[0.022, 0.006, 6, 18]} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      <Wreath />
    </group>
  );
}

/** a fir wreath on the door: sprigs of needles round a ring, red berries and pine cones in it, a red velvet bow below */
function Wreath() {
  const { sprigs, berries, cones } = useMemo(() => {
    const r = rng(77), o = new THREE.Object3D();
    const sprigs = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.05), new THREE.MeshLambertMaterial({ map: needleTexture(13), alphaTest: 0.4, side: THREE.DoubleSide, color: "#3e6b45" }), 140);
    for (let i = 0; i < 140; i++) {
      const a = (i / 140) * Math.PI * 2 + r() * 0.1, rad = 0.15 + (r() - 0.5) * 0.06;
      o.position.set(Math.cos(a) * rad, Math.sin(a) * rad, (r() - 0.3) * 0.035);
      o.rotation.set((r() - 0.5) * 0.9, (r() - 0.5) * 0.9, a + Math.PI / 2 + (r() - 0.5) * 0.9);
      o.scale.setScalar(0.8 + r() * 0.5);
      o.updateMatrix();
      sprigs.setMatrixAt(i, o.matrix);
    }
    const berries = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 8, 6), new THREE.MeshPhysicalMaterial({ color: "#a3101f", roughness: 0.2, clearcoat: 1 }), 30);
    for (let i = 0; i < 30; i++) {
      const a = Math.floor(i / 3) * 0.63 + (i % 3) * 0.05 + 0.3, rad = 0.15 + (r() - 0.5) * 0.03;
      o.position.set(Math.cos(a) * rad + (r() - 0.5) * 0.02, Math.sin(a) * rad + (r() - 0.5) * 0.02, 0.03);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(1);
      o.updateMatrix();
      berries.setMatrixAt(i, o.matrix);
    }
    const cones = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: "#6b4a2c", roughness: 0.9 }), 5);
    for (let i = 0; i < 5; i++) {
      const a = 0.9 + i * 1.15;
      o.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.03);
      o.rotation.set(0, 0, a);
      o.scale.set(0.026, 0.017, 0.017);
      o.updateMatrix();
      cones.setMatrixAt(i, o.matrix);
    }
    return { sprigs, berries, cones };
  }, []);
  const velvet = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#8f1424", roughness: 0.6, sheen: 1, sheenColor: new THREE.Color("#ff6f7f"), sheenRoughness: 0.4 }), []);
  return (
    <group position={[DOOR.x, 1.55, ROOM.z1 - 0.045]} rotation-y={Math.PI}>
      <primitive object={sprigs} />
      <primitive object={berries} />
      <primitive object={cones} />
      <group position={[0, -0.15, 0.04]}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.038, 0.004, 0]} rotation={[0, s * 0.3, s * 0.35]} scale={[1.25, 0.8, 0.5]} castShadow material={velvet}>
            <torusGeometry args={[0.03, 0.011, 8, 20]} />
          </mesh>
        ))}
        <mesh material={velvet} scale={[1, 0.85, 0.7]}><sphereGeometry args={[0.016, 12, 10]} /></mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.026, -0.06, -0.004]} rotation-z={s * 0.28} material={velvet}><boxGeometry args={[0.024, 0.1, 0.004]} /></mesh>
        ))}
      </group>
    </group>
  );
}
