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
import { DESK_Y } from "./Desk";
import { DOOR, ROOM } from "./Room";
import { foliage, needleTexture, spruceBranches, spruceCore } from "./Trees";

// What the room puts out for the year's occasions (lib/occasions keeps the dates). For Christmas, from the first of
// December to Epiphany: a Norway spruce in a woven basket by the right-hand window, warm fairy lights twinkling in it
// and glass baubles, a gold star on top, presents under it, and a wreath on the door. Round Tết: red silk lanterns
// hung over the room, a branch of peach blossom in a tall vase where the tree stood, and red envelopes on the desk.
// For the Mid-Autumn Festival: star lanterns glowing over the room, and mooncakes on a plate. At the end of October:
// carved pumpkins by the door and on the desk, a candle in each.

export default function Occasions() {
  const on = useOccasions();
  return (
    <>
      {on.has("christmas") && <Christmas />}
      {on.has("tet") && <Tet />}
      {on.has("midautumn") && <MidAutumn />}
      {on.has("halloween") && <Halloween />}
    </>
  );
}

/** how dark it is: what the candles and lanterns glow by */
const dusk = () => THREE.MathUtils.smoothstep(SKY.night, 0.2, 0.8);
/** a string from the ceiling down to what hangs on it */
function Hanger({ from, to }: { from: number; to: number }) {
  return (
    <mesh position={[0, (from + to) / 2, 0]} material={STRING}><cylinderGeometry args={[0.0012, 0.0012, from - to, 4]} /></mesh>
  );
}
const STRING = new THREE.MeshStandardMaterial({ color: "#3a3330", roughness: 0.8 });
/** the desk's top, where things are set down on it */
const DESK_TOP = DESK_Y;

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

// ---------------------------------------------------------------- Tết
/** red silk lanterns over the room, at these places; the flat ceiling is ROOM.h up */
const LANTERNS: [number, number, number][] = [[-0.85, 2.45, 0.15], [0, 2.3, 0.35], [0.85, 2.5, 0.1]];
function silk() {
  return canvasTexture(128, 64, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#9e0e1c");
    g.addColorStop(0.5, "#d81f2a");
    g.addColorStop(1, "#9e0e1c");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(90,0,10,0.35)";
    for (let i = 0; i < 16; i++) c.fillRect((i / 16) * w, 0, 1.5, h);
    c.fillStyle = "#e9b949";
    c.fillRect(0, h * 0.47, w, h * 0.06);
  }).texture;
}
function Tet() {
  const m = useMemo(() => {
    const t = silk();
    t.wrapS = THREE.RepeatWrapping;
    return {
      silk: new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: "#ff3a2a", emissiveMap: t, emissiveIntensity: 0.1, side: THREE.DoubleSide }),
      gold: new THREE.MeshStandardMaterial({ color: "#d9a93c", roughness: 0.35, metalness: 0.8 }),
      tassel: new THREE.MeshStandardMaterial({ color: "#e0b040", roughness: 0.7 }),
      vase: new THREE.MeshPhysicalMaterial({ color: "#2f5f8a", roughness: 0.15, clearcoat: 1 }),
      bark: new THREE.MeshStandardMaterial({ color: "#3b2a22", roughness: 0.9 }),
      petal: new THREE.MeshStandardMaterial({ color: "#f6a9bf", roughness: 0.6, side: THREE.DoubleSide, emissive: "#f6a9bf", emissiveIntensity: 0.08 }),
      bud: new THREE.MeshStandardMaterial({ color: "#d9466e", roughness: 0.5 }),
      envelope: new THREE.MeshStandardMaterial({ map: canvasTexture(64, 112, (c, w, h) => {
        c.fillStyle = "#c8102e"; c.fillRect(0, 0, w, h);
        c.strokeStyle = "#f2c14e"; c.lineWidth = 3; c.strokeRect(5, 5, w - 10, h - 10);
        c.fillStyle = "#f2c14e";
        for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; c.beginPath(); c.ellipse(w / 2 + Math.cos(a) * 9, h * 0.42 + Math.sin(a) * 9, 7, 4, a, 0, Math.PI * 2); c.fill(); }
        c.beginPath(); c.arc(w / 2, h * 0.42, 4, 0, Math.PI * 2); c.fillStyle = "#c8102e"; c.fill();
      }).texture, roughness: 0.5 }),
    };
  }, []);
  // the lantern: a round of red silk between gold rims, a gold tassel below
  const g = useMemo(() => {
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI; prof.push(new THREE.Vector2(Math.max(0.055, Math.cos(a) * 0.17), Math.sin(a) * 0.13)); }
    return { body: new THREE.LatheGeometry(prof, 32), rim: new THREE.CylinderGeometry(0.06, 0.062, 0.02, 24), tassel: new THREE.CylinderGeometry(0.008, 0.026, 0.17, 14, 1, true) };
  }, []);
  // a branch of peach blossom: dark twigs forking up and out of a tall blue vase, pink flowers and buds thick along them
  const blossom = useMemo(() => {
    const r = rng(214), tubes: THREE.BufferGeometry[] = [], flowers: THREE.Matrix4[] = [], buds: THREE.Matrix4[] = [];
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
      const to = from.clone().addScaledVector(dir, len), mid = from.clone().lerp(to, 0.5).add(V((r() - 0.5) * len * 0.15, 0, (r() - 0.5) * len * 0.15));
      const curve = new THREE.CatmullRomCurve3([from, mid, to]);
      tubes.push(new THREE.TubeGeometry(curve, 6, rad, 5, false));
      const n = Math.round(len * 26);
      for (let i = 0; i < n; i++) {
        const u = 0.25 + (i / n) * 0.75, p = curve.getPointAt(u), o = new THREE.Object3D();
        o.position.copy(p).add(V((r() - 0.5) * 0.02, (r() - 0.5) * 0.02, (r() - 0.5) * 0.02));
        o.lookAt(p.clone().add(V(r() - 0.5, r() * 0.8, r() - 0.5)));
        o.scale.setScalar(0.016 + r() * 0.01);
        o.updateMatrix();
        (r() < 0.75 ? flowers : buds).push(o.matrix.clone());
      }
      if (depth > 0) for (let k = 0; k < 2 + (depth > 1 ? 1 : 0); k++) {
        const d2 = dir.clone().add(V((r() - 0.5) * 1.1, 0.25 + r() * 0.4, (r() - 0.5) * 1.1)).normalize();
        grow(curve.getPointAt(0.45 + r() * 0.5), d2, len * (0.55 + r() * 0.2), rad * 0.62, depth - 1);
      }
    };
    grow(V(0, 0.5, 0), V(0.05, 1, 0.02).normalize(), 0.55, 0.012, 3);
    grow(V(0.02, 0.5, 0.01), V(-0.4, 1, 0.2).normalize(), 0.45, 0.009, 2);
    // a five-petalled flower, flat
    const s = new THREE.Shape();
    for (let k = 0; k <= 50; k++) { const a = (k / 50) * Math.PI * 2, rr = 0.6 + 0.4 * Math.abs(Math.cos(a * 2.5)); if (k) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.moveTo(rr, 0); }
    return { wood: mergeAll(tubes), flower: new THREE.ShapeGeometry(s, 2), flowers, buds };
  }, []);
  const meshes = useMemo(() => {
    const fl = new THREE.InstancedMesh(blossom.flower, m.petal, blossom.flowers.length);
    blossom.flowers.forEach((mx, i) => fl.setMatrixAt(i, mx));
    const bd = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 8, 6), m.bud, blossom.buds.length);
    blossom.buds.forEach((mx, i) => bd.setMatrixAt(i, mx));
    fl.castShadow = bd.castShadow = true;
    return { fl, bd };
  }, [blossom, m]);
  const vase = useMemo(() => new THREE.LatheGeometry([[0, 0], [0.09, 0], [0.12, 0.08], [0.13, 0.22], [0.1, 0.38], [0.06, 0.46], [0.055, 0.5], [0.07, 0.52], [0.065, 0.53], [0.05, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 40), []);
  const lanterns = useRef<(THREE.Group | null)[]>([]);
  const glow = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, k = dusk();
    m.silk.emissiveIntensity = 0.12 + k * 1.1;
    if (glow.current) glow.current.intensity = k * 1.6;
    lanterns.current.forEach((l, i) => { if (l) l.rotation.z = Math.sin(t * 0.7 + i * 2) * 0.03; });
  });
  return (
    <group>
      {LANTERNS.map(([x, y, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <Hanger from={ROOM.h} to={y + 0.14} />
          <group ref={(l) => { lanterns.current[i] = l; }} position={[0, y, 0]}>
            <mesh geometry={g.body} castShadow material={m.silk} />
            <mesh geometry={g.rim} position={[0, 0.13, 0]} material={m.gold} />
            <mesh geometry={g.rim} position={[0, -0.13, 0]} material={m.gold} />
            <mesh position={[0, -0.155, 0]} material={m.gold}><sphereGeometry args={[0.012, 10, 8]} /></mesh>
            <mesh geometry={g.tassel} position={[0, -0.25, 0]} material={m.tassel} />
          </group>
        </group>
      ))}
      <pointLight ref={glow} position={[0, 2.3, 0.25]} color="#ff5a3c" intensity={0} distance={4} decay={2} />
      <group position={[TREE.x, 0, TREE.z]}>
        <mesh geometry={vase} castShadow receiveShadow material={m.vase} />
        <mesh geometry={blossom.wood} castShadow material={m.bark} />
        <primitive object={meshes.fl} />
        <primitive object={meshes.bd} />
      </group>
      {/* red envelopes on the desk, beside the phone */}
      {[[0.42, -1.72, 0.3], [0.47, -1.7, -0.15]].map(([x, z, yaw], i) => (
        <mesh key={i} position={[x, DESK_TOP + 0.002 + i * 0.0025, z]} rotation-y={yaw} castShadow material={m.envelope}><boxGeometry args={[0.09, 0.002, 0.16]} /></mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- Mid-Autumn
/** star lanterns: red and yellow cellophane on a frame, a candle inside, paper streamers from the points */
function MidAutumn() {
  const g = useMemo(() => {
    const s = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + (k / 10) * Math.PI * 2, rr = k % 2 ? 0.075 : 0.19; if (k) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const star = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.012, bevelSegments: 2 }).translate(0, 0, -0.035);
    const cakes = Array.from({ length: 3 }, (_, i) => i);
    return { star, cakes };
  }, []);
  const m = useMemo(() => ({
    red: new THREE.MeshStandardMaterial({ color: "#e0262f", roughness: 0.3, transparent: true, opacity: 0.88, emissive: "#ff4a2a", emissiveIntensity: 0.15 }),
    yellow: new THREE.MeshStandardMaterial({ color: "#f5c518", roughness: 0.3, transparent: true, opacity: 0.88, emissive: "#ffc23a", emissiveIntensity: 0.15 }),
    streamer: new THREE.MeshStandardMaterial({ color: "#f2d16b", roughness: 0.6, side: THREE.DoubleSide }),
    plate: new THREE.MeshPhysicalMaterial({ color: "#f4f1ea", roughness: 0.2, clearcoat: 1 }),
    cake: new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, (c, w, h) => {
      c.fillStyle = "#b8742c"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(90,45,10,0.65)"; c.lineWidth = 3;
      c.beginPath(); c.arc(w / 2, h / 2, w * 0.36, 0, Math.PI * 2); c.stroke();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; c.beginPath(); c.arc(w / 2 + Math.cos(a) * w * 0.25, h / 2 + Math.sin(a) * h * 0.25, w * 0.08, 0, Math.PI * 2); c.stroke(); }
      c.beginPath(); c.arc(w / 2, h / 2, w * 0.1, 0, Math.PI * 2); c.stroke();
    }).texture, roughness: 0.6 }),
    side: new THREE.MeshStandardMaterial({ color: "#a8652a", roughness: 0.7 }),
  }), []);
  const stars = useRef<(THREE.Group | null)[]>([]);
  const glow = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, k = dusk(), flicker = 0.9 + 0.1 * Math.sin(t * 13) * Math.sin(t * 7.3);
    m.red.emissiveIntensity = 0.15 + k * 1.3 * flicker;
    m.yellow.emissiveIntensity = 0.15 + k * 1.1 * flicker;
    if (glow.current) glow.current.intensity = k * 1.4 * flicker;
    stars.current.forEach((g2, i) => { if (g2) g2.rotation.y = Math.sin(t * 0.35 + i * 2) * 0.35; });
  });
  return (
    <group>
      {([[-0.9, 2.35, 0.3, "red"], [0.75, 2.5, 0.05, "yellow"]] as const).map(([x, y, z, c], i) => (
        <group key={i} position={[x, 0, z]}>
          <Hanger from={ROOM.h} to={y + 0.19} />
          <group ref={(g2) => { stars.current[i] = g2; }} position={[0, y, 0]}>
            <mesh geometry={g.star} castShadow material={m[c]} />
            {[0, 1, 2, 3, 4].map((k) => {
              const a = Math.PI / 2 + (k / 5) * Math.PI * 2;
              return (
                <mesh key={k} position={[Math.cos(a) * 0.19, Math.sin(a) * 0.19 - 0.09, 0]} material={m.streamer}><planeGeometry args={[0.025, 0.18]} /></mesh>
              );
            })}
          </group>
        </group>
      ))}
      <pointLight ref={glow} position={[0, 2.3, 0.2]} color="#ffae4a" intensity={0} distance={4} decay={2} />
      {/* mooncakes on a plate, in front of the headphones */}
      <group position={[-0.36, DESK_TOP, -1.72]}>
        <mesh position={[0, 0.006, 0]} receiveShadow castShadow material={m.plate}><cylinderGeometry args={[0.1, 0.085, 0.012, 32]} /></mesh>
        {g.cakes.map((i) => (
          <mesh key={i} position={[Math.cos(i * 2.1) * 0.045, 0.012 + 0.016, Math.sin(i * 2.1) * 0.045]} castShadow material={[m.side, m.cake, m.side]}>
            <cylinderGeometry args={[0.032, 0.033, 0.032, 28]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ---------------------------------------------------------------- Halloween
/** a pumpkin's skin, and the face carved in it: dark by day, lit by the candle inside */
function pumpkinFace(glow: boolean) {
  return canvasTexture(256, 128, (c, w, h) => {
    c.fillStyle = glow ? "#000000" : "#d8701d";
    c.fillRect(0, 0, w, h);
    if (!glow) {
      c.fillStyle = "rgba(120,50,0,0.35)";
      for (let i = 0; i < 10; i++) c.fillRect((i / 10) * w, 0, 3, h);
    }
    // the face looks along +z, a quarter of the way round
    const cx = w * 0.25, cy = h * 0.52;
    c.fillStyle = glow ? "#ffcf5a" : "#3a1a06";
    const tri = (x: number, y: number, s: number) => { c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y + s * 0.7); c.lineTo(x - s, y + s * 0.7); c.closePath(); c.fill(); };
    tri(cx - 18, cy - 16, 9);
    tri(cx + 18, cy - 16, 9);
    tri(cx, cy - 2, 5);
    c.beginPath();
    c.moveTo(cx - 30, cy + 8);
    for (let k = 0; k <= 8; k++) c.lineTo(cx - 30 + k * 7.5, cy + 8 + (k % 2 ? 7 : 0) + Math.sin((k / 8) * Math.PI) * 8);
    c.lineTo(cx + 30, cy + 8);
    c.quadraticCurveTo(cx, cy + 36, cx - 30, cy + 8);
    c.fill();
  }).texture;
}
function Halloween() {
  const g = useMemo(() => {
    const geo = new THREE.SphereGeometry(1, 40, 24);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), rib = 1 + 0.07 * Math.cos(a * 10);
      p.setXYZ(i, x * rib, y * 0.78 - (Math.abs(y) > 0.95 ? 0.08 * Math.sign(y) : 0), z * rib);
    }
    geo.computeVertexNormals();
    return { geo, stem: new THREE.CylinderGeometry(0.06, 0.1, 0.35, 8).translate(0, 0.92, 0) };
  }, []);
  const m = useMemo(() => ({
    skin: new THREE.MeshStandardMaterial({ map: pumpkinFace(false), emissive: "#ffffff", emissiveMap: pumpkinFace(true), emissiveIntensity: 0.3, roughness: 0.55 }),
    stem: new THREE.MeshStandardMaterial({ color: "#5a5a2a", roughness: 0.8 }),
  }), []);
  const glow = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, flicker = 0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 6.1);
    m.skin.emissiveIntensity = (0.3 + dusk() * 1.8) * flicker;
    if (glow.current) glow.current.intensity = dusk() * 0.9 * flicker;
  });
  // each turned to face the middle of the room
  const PUMPKINS: [number, number, number, number][] = [[1.25, 0, 3.02, 0.17], [2.58, 0, 3.0, 0.13], [1.08, DESK_TOP, -1.88, 0.075]];
  return (
    <group>
      {PUMPKINS.map(([x, y, z, sz], i) => (
        <group key={i} position={[x, y + sz * 0.78, z]} rotation-y={Math.atan2(-x, 0.5 - z)} scale={sz}>
          <mesh geometry={g.geo} castShadow receiveShadow material={m.skin} />
          <mesh geometry={g.stem} castShadow material={m.stem} />
        </group>
      ))}
      <pointLight ref={glow} position={[1.9, 0.4, 2.7]} color="#ff9a3a" intensity={0} distance={3} decay={2} />
    </group>
  );
}

/** geometries merged into one, whatever attributes they carry beyond position and normal dropped */
function mergeAll(parts: THREE.BufferGeometry[]) {
  const P: number[] = [], N: number[] = [];
  for (const g of parts) {
    const ng = g.index ? g.toNonIndexed() : g;
    P.push(...(ng.attributes.position.array as Float32Array));
    N.push(...(ng.attributes.normal.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  return out;
}
