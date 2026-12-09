"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { SKY, type Season } from "../lib/sky";
import { canvasTexture, rng } from "../lib/textures";
import { TIME } from "./view";

// What lives out there, by the season and the hour. Small birds flit about the trees below the house in little
// groups, flying in bursts and dips; swallows swoop over the hillside in spring and summer; gulls wheel over the lake,
// mostly gliding; crows go over in autumn and winter; geese pass high in a V in spring and autumn; a buzzard circles in
// summer; bats come out at dusk on summer evenings. Butterflies dance outside the glass on spring and summer days.
// On the lake ducks paddle about, each trailing its wake, and in winter there are swans. Every creature is a small
// instanced mesh: the wings beat in the vertex shader, and where each one is going is worked out here, once a frame.

const LAKE_Y = -14;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- birds
/** a bird one unit across the wings, flying toward +z: a body, a tail, and two wings that beat (aWing: 0 at the
 * shoulder, 1 at the tip). `pointed` wings sweep back to fine tips (swallows, swifts); broad ones are long and
 * fingered (gulls, geese, buzzards); a bat's are skin, scalloped between its fingers. */
function birdGeometry(shape: "small" | "pointed" | "broad" | "bat", body: string, wing: string, tip: string) {
  const P: number[] = [], C: number[] = [], W: number[] = [];
  const cb = new THREE.Color(body), cw = new THREE.Color(wing), ct = new THREE.Color(tip);
  const tri = (a: number[], b: number[], c: number[], ca: THREE.Color, cbb: THREE.Color, cc: THREE.Color, wa: number, wb: number, wc: number) => {
    P.push(...a, ...b, ...c);
    C.push(ca.r, ca.g, ca.b, cbb.r, cbb.g, cbb.b, cc.r, cc.g, cc.b);
    W.push(wa, wb, wc);
  };
  const L = shape === "broad" ? 0.42 : shape === "bat" ? 0.3 : 0.5;
  // the body: a slim diamond, nose to tail, seen from any side
  const nose = [0, 0, L * 0.55], tail = [0, 0, -L * 0.5], up = [0, 0.035, 0], down = [0, -0.04, 0.02], l = [-0.045, 0, 0.05], r = [0.045, 0, 0.05];
  for (const [a, b] of [[up, l], [l, down], [down, r], [r, up]]) { tri(nose, a, b, cb, cb, cb, 0, 0, 0); tri(tail, b, a, cb, cb, cb, 0, 0, 0); }
  // the tail: forked for swallows, a fan for the rest
  const tl = shape === "pointed" ? 0.34 : 0.16;
  tri([0, 0, -L * 0.45], [-0.07, 0, -L * 0.45 - tl], [0.07, 0, -L * 0.45 - tl], cb, cw, cw, 0, 0, 0);
  if (shape === "pointed") tri([0, 0, -L * 0.45 - tl * 0.5], [-0.07, 0, -L * 0.45 - tl], [0.07, 0, -L * 0.45 - tl], cb, cb, cb, 0, 0, 0);
  // the wings: a leading edge out to the tip, swept back, and the trailing edge back in
  for (const s of [-1, 1]) {
    const root0 = [s * 0.04, 0, 0.1], root1 = [s * 0.04, 0, shape === "broad" ? -0.14 : -0.08];
    const mid0 = [s * 0.25, 0, shape === "pointed" ? 0.02 : 0.08], mid1 = [s * 0.25, 0, shape === "broad" ? -0.13 : shape === "bat" ? -0.02 : -0.06];
    const tipP = [s * 0.5, 0, shape === "pointed" ? -0.2 : shape === "small" ? -0.04 : -0.02];
    const tipB = shape === "broad" ? [s * 0.5, 0, -0.12] : shape === "bat" ? [s * 0.42, 0, -0.16] : tipP;
    tri(root0, mid0, mid1, cw, cw, cw, 0.08, 0.5, 0.5);
    tri(root0, mid1, root1, cw, cw, cw, 0.08, 0.5, 0.08);
    tri(mid0, tipP, tipB, cw, ct, ct, 0.5, 1, 1);
    tri(mid0, tipB, mid1, cw, ct, cw, 0.5, 1, 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute("aWing", new THREE.Float32BufferAttribute(W, 1));
  g.computeVertexNormals();
  return g;
}

/** wings that beat: each instance at its own rate and phase, `aAmp` from a glide (0) to a full beat (1) */
function wingMaterial(extra?: Partial<THREE.MeshLambertMaterialParameters>) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...extra });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = TIME;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nattribute float aWing, aRate, aPhase, aAmp, aOpen;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        float side = sign(transformed.x);
        // the wing swings up and down about the body, bending more toward the tip; a little held up when gliding
        float beat = sin(uTime * aRate + aPhase);
        float ang = (beat * .95 * aAmp + .12 + aOpen) * aWing;
        float rad = abs(transformed.x);
        transformed.x = side * rad * cos(ang);
        transformed.y += rad * sin(ang);
        transformed.z += aWing * beat * aAmp * .04;`);
  };
  m.customProgramCacheKey = () => "wings";
  return m;
}

type Bird = { p: THREE.Vector3; v: THREE.Vector3; bank: number; seed: number; amp: number; alive: number };
type Species = {
  name: string;
  shape: "small" | "pointed" | "broad" | "bat";
  colors: [string, string, string];
  span: number;
  rate: number;
  count: number;
  /** where each one is now, given the time, its index and the seasonal knobs; also its wingbeat */
  fly: (b: Bird, i: number, t: number, out: THREE.Vector3) => number;
  /** whether they're out: by the time of day */
  out: () => number;
};

const day = () => 1 - THREE.MathUtils.smoothstep(SKY.night, 0.25, 0.6);
const dusk = () => {
  const h = SKY.hours, s = SKY.set;
  return THREE.MathUtils.smoothstep(h, s - 0.2, s + 0.25) * (1 - THREE.MathUtils.smoothstep(h, s + 2.2, s + 2.8));
};

/** a smooth loop round a centre: a squashed, tilted figure-of-eight, so no two go round alike */
function loop(t: number, cx: number, cy: number, cz: number, rx: number, rz: number, ry: number, out: THREE.Vector3) {
  return out.set(cx + Math.sin(t) * rx, cy + Math.sin(t * 2.1 + 1) * ry, cz + Math.sin(t * 2 + 0.5) * rz * 0.6 + Math.cos(t) * rz * 0.4);
}

const SPECIES: Record<string, Species> = {
  // sparrows and finches: a group flitting about the trees below the house, in bursts of wingbeats and dips between
  songbirds: {
    name: "songbirds", shape: "small", colors: ["#6b5a48", "#56483a", "#3f342a"], span: 0.24, rate: 32, count: 7,
    fly: (b, i, t, out) => {
      const g = i < 4 ? 0 : 1, T = t * (g ? 0.11 : 0.09) + g * 4;
      loop(T, g ? 14 : -10, -1.5 + (g ? 1 : 0), -16 - g * 6, 9, 8, 2.5, out);
      out.x += Math.sin(t * 0.7 + i * 2.3) * 1.4;
      out.z += Math.cos(t * 0.6 + i * 1.7) * 1.2;
      const burst = Math.sin(t * 5 + i * 1.3) > -0.1 ? 1 : 0.05;
      out.y += Math.sin(t * 5 + i * 1.3) * 0.35;
      return burst;
    },
    out: day,
  },
  // swallows: fast, long swoops over the hillside and down toward the water
  swallows: {
    name: "swallows", shape: "pointed", colors: ["#1d2738", "#1a2232", "#141a26"], span: 0.33, rate: 17, count: 7,
    fly: (b, i, t, out) => {
      loop(t * (0.16 + (i % 3) * 0.02) + i * 0.9, (i % 2 ? 1 : -1) * 18, 1 + (i % 3) * 2, -40 - (i % 4) * 8, 26, 22, 5, out);
      return Math.sin(t * 1.3 + i) > 0.2 ? 0.85 : 0.1;
    },
    out: day,
  },
  // gulls: wide circles over the lake, gliding, a few slow beats now and then
  gulls: {
    name: "gulls", shape: "broad", colors: ["#f1f1ec", "#e9e9e4", "#2e2e30"], span: 1.25, rate: 5.2, count: 4,
    fly: (b, i, t, out) => {
      const T = t * (0.07 + i * 0.008) + i * 1.6, R = 30 + i * 9;
      out.set(-30 + i * 22 + Math.cos(T) * R, 10 + i * 3 + Math.sin(T * 1.7) * 2, -120 - i * 12 + Math.sin(T) * R * 0.5);
      return Math.sin(t * 0.5 + i * 2) > 0.6 ? 0.55 : 0.02;
    },
    out: day,
  },
  // crows: a few going over, steady and unhurried, now one way, now the other
  crows: {
    name: "crows", shape: "broad", colors: ["#141414", "#121212", "#0d0d0d"], span: 0.95, rate: 6, count: 3,
    fly: (b, i, t, out) => {
      const period = 46, k = ((t + i * 2.5) % period) / period, dir = Math.floor((t + i * 2.5) / period) % 2 ? 1 : -1;
      out.set(dir * (-90 + k * 180), 9 + i * 1.5 + Math.sin(t * 0.8 + i) * 0.8, -55 - i * 6 + Math.sin(k * 6) * 4);
      return 0.75;
    },
    out: day,
  },
  // geese: a V of nine, high up, crossing the whole view every few minutes
  geese: {
    name: "geese", shape: "broad", colors: ["#6e6a60", "#5e5a52", "#2f2e2b"], span: 1.6, rate: 5.6, count: 9,
    fly: (b, i, t, out) => {
      const period = 140, k = (t % period) / period;
      const lead = V(-170 + k * 340, 42, -150 + k * 30);
      const rank = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
      out.copy(lead).add(V(-rank * 3.2, rank * 0.15 + Math.sin(t * 0.9 + i) * 0.2, side * rank * 2.6));
      return 0.6;
    },
    out: day,
  },
  // a buzzard on a thermal over the hillside, round and round, hardly beating its wings
  buzzard: {
    name: "buzzard", shape: "broad", colors: ["#5b4636", "#4e3c2e", "#2a211b"], span: 1.25, rate: 4.5, count: 1,
    fly: (b, i, t, out) => {
      const T = t * 0.18;
      out.set(14 + Math.cos(T) * 22, 26 + Math.sin(t * 0.05) * 6, -70 + Math.sin(T) * 22);
      return Math.sin(t * 0.3) > 0.85 ? 0.5 : 0.02;
    },
    out: day,
  },
  // bats at dusk: jinking about the trees close to the house
  bats: {
    name: "bats", shape: "bat", colors: ["#1d1816", "#191413", "#120e0d"], span: 0.3, rate: 22, count: 5,
    fly: (b, i, t, out) => {
      loop(t * (0.45 + i * 0.05) + i * 2, (i % 2 ? 1 : -1) * 9, 1 + (i % 3), -13 - (i % 3) * 3, 7, 6, 2, out);
      out.x += Math.sin(t * 7 + i) * 0.5;
      out.y += Math.sin(t * 9 + i * 2) * 0.4;
      return 1;
    },
    out: dusk,
  },
};
const BY_SEASON: Record<Season, string[]> = {
  spring: ["songbirds", "swallows", "gulls", "geese"],
  summer: ["songbirds", "swallows", "gulls", "buzzard", "bats"],
  autumn: ["songbirds", "gulls", "crows", "geese"],
  winter: ["crows", "gulls", "songbirds"],
};

function Birds({ species }: { species: Species }) {
  const { mesh, birds, amp } = useMemo(() => {
    const geo = birdGeometry(species.shape, ...species.colors);
    const n = species.count, r = rng(species.name.length * 31 + species.count);
    const rate = new Float32Array(n), phase = new Float32Array(n), amp = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), open = new Float32Array(n);
    for (let i = 0; i < n; i++) { rate[i] = species.rate * (0.85 + r() * 0.3); phase[i] = r() * 6.3; open[i] = species.shape === "broad" ? 0.08 : 0; }
    geo.setAttribute("aRate", new THREE.InstancedBufferAttribute(rate, 1));
    geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
    geo.setAttribute("aOpen", new THREE.InstancedBufferAttribute(open, 1));
    amp.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aAmp", amp);
    const mesh = new THREE.InstancedMesh(geo, wingMaterial(), n);
    mesh.frustumCulled = false;
    const birds: Bird[] = Array.from({ length: n }, () => ({ p: V(), v: V(0, 0, 1), bank: 0, seed: r(), amp: 0, alive: 0 }));
    return { mesh, birds, amp };
  }, [species]);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), next: V(), d: V(), dir: V(), cross: V() }), []);
  useFrame((_, dt) => {
    const t = TIME.value, out = species.out(), { o, next, d } = tmp;
    birds.forEach((b, i) => {
      const beat = species.fly(b, i, t, next);
      d.subVectors(next, b.p);
      // the first time, or after a long gap, jump straight there
      if (b.alive === 0 || d.lengthSq() > 400) { b.p.copy(next); b.alive = 1; }
      else {
        if (d.lengthSq() > 1e-8) {
          tmp.dir.copy(d).normalize();
          // banked into its turns
          const turn = tmp.cross.copy(b.v).cross(tmp.dir).y;
          b.bank += (THREE.MathUtils.clamp(-turn * 12, -0.9, 0.9) - b.bank) * Math.min(1, dt * 4);
          b.v.lerp(tmp.dir, Math.min(1, dt * 8));
        }
        b.p.copy(next);
      }
      b.amp += (beat - b.amp) * Math.min(1, dt * 6);
      amp.setX(i, b.amp);
      o.position.copy(b.p);
      o.lookAt(next.copy(b.p).add(b.v));
      o.rotateZ(b.bank);
      o.scale.setScalar(species.span * out);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    amp.needsUpdate = true;
    mesh.visible = out > 0.01;
  });
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------- butterflies
/** four kinds side by side, each wing (fore and hind together) with its base at the left: a cabbage white, a
 * brimstone, a painted lady and a common blue */
function wingAtlas() {
  return canvasTexture(512, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const cell = w / 4;
    const kinds: { fore: string; hind: string; edge: string; spots: string; tip?: string }[] = [
      { fore: "#f6f4ea", hind: "#f2f0e2", edge: "#f6f4ea", spots: "#2b2a28", tip: "#3a3936" },
      { fore: "#f3ea86", hind: "#eee37a", edge: "#e6d96a", spots: "#d9902a" },
      { fore: "#e8893a", hind: "#e49a4a", edge: "#2d2520", spots: "#1f1a17", tip: "#2a221c" },
      { fore: "#7fa4e6", hind: "#8aaeea", edge: "#f4f4f4", spots: "#3c4f88" },
    ];
    kinds.forEach((k, i) => {
      const x0 = i * cell;
      c.save();
      c.translate(x0, h / 2);
      // the forewing reaches forward and out, the hindwing back
      c.fillStyle = k.fore;
      c.beginPath();
      c.moveTo(4, -2);
      c.bezierCurveTo(cell * 0.3, -h * 0.5, cell * 0.85, -h * 0.48, cell * 0.95, -h * 0.2);
      c.bezierCurveTo(cell * 0.8, -h * 0.02, cell * 0.4, 0, 4, 4);
      c.fill();
      c.fillStyle = k.hind;
      c.beginPath();
      c.moveTo(4, 2);
      c.bezierCurveTo(cell * 0.45, h * 0.05, cell * 0.75, h * 0.22, cell * 0.62, h * 0.44);
      c.bezierCurveTo(cell * 0.4, h * 0.5, cell * 0.12, h * 0.3, 4, 6);
      c.fill();
      if (k.tip) {
        c.fillStyle = k.tip;
        c.beginPath();
        c.ellipse(cell * 0.82, -h * 0.3, cell * 0.12, h * 0.12, -0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = k.spots;
      for (const [sx, sy, rr] of [[0.55, -0.22, 0.04], [0.68, -0.12, 0.03], [0.4, 0.22, 0.035]]) { c.beginPath(); c.arc(cell * sx, h * sy, h * rr, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = k.edge;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(cell * 0.95, -h * 0.2);
      c.bezierCurveTo(cell * 0.8, -h * 0.02, cell * 0.4, 0, 4, 4);
      c.stroke();
      c.restore();
    });
  }).texture;
}

function Butterflies({ season }: { season: Season }) {
  const n = season === "summer" ? 8 : 5;
  const { mesh, flies } = useMemo(() => {
    // two wings, each a quad from the body out; aWing 1 at the outer edge, for the beat; the species picks its picture
    const P: number[] = [], U: number[] = [], W: number[] = [], I: number[] = [];
    for (const s of [-1, 1]) {
      const b = P.length / 3;
      P.push(0, 0, 0.6, s * 1, 0, 0.6, s * 1, 0, -0.6, 0, 0, -0.6);
      U.push(0, 1, 1, 1, 1, 0, 0, 0);
      W.push(0, 1, 1, 0);
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    geo.setAttribute("aWing", new THREE.Float32BufferAttribute(W, 1));
    geo.setIndex(I);
    geo.computeVertexNormals();
    const r = rng(7), kinds = season === "spring" ? [0, 0, 1, 0, 3] : [2, 0, 3, 1, 2, 0, 3, 2];
    const species = new Float32Array(n), phase = new Float32Array(n);
    for (let i = 0; i < n; i++) { species[i] = kinds[i % kinds.length]; phase[i] = r() * 6.3; }
    geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(species, 1));
    geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
    const m = new THREE.MeshLambertMaterial({ map: wingAtlas(), alphaTest: 0.5, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = TIME;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;\nattribute float aWing, aKind, aPhase;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vec2((aKind + uv.x) / 4., uv.y);\n#endif")
        .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
          // the wings clap up and open again, fast, with pauses held open
          float k = .5 + .5 * sin(uTime * 22. + aPhase), ang = (1.25 * pow(k, 1.5) - .15) * aWing;
          float side = sign(transformed.x), rad = abs(transformed.x);
          transformed.x = side * rad * cos(ang);
          transformed.y += rad * sin(ang);`);
    };
    m.customProgramCacheKey = () => "butterfly";
    const mesh = new THREE.InstancedMesh(geo, m, n);
    mesh.frustumCulled = false;
    // their patches: along the outside of the big window, at about the height of the sill, a couple round the sides
    const flies = Array.from({ length: n }, (_, i) => ({
      home: i < n - 2 ? V(-2.6 + (i / (n - 3)) * 5.2 + (r() - 0.5), 0.6 + r() * 0.9, -3.6 - r() * 1.6) : V((i % 2 ? 1 : -1) * (4.6 + r() * 1.5), 0.5 + r() * 0.9, -1.5 - r() * 2),
      p: V(), v: V(), seed: r() * 100,
    }));
    return { mesh, flies };
  }, [season, n]);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), want: V(), look: V() }), []);
  useFrame((_, dt) => {
    const t = TIME.value, { o, want, look } = tmp, on = day();
    flies.forEach((f, i) => {
      // a wandering, jinking path round its patch, never through the glass
      const s = f.seed;
      want.set(
        f.home.x + Math.sin(t * 0.37 + s) * 1.8 + Math.sin(t * 1.9 + s * 2) * 0.35,
        f.home.y + Math.sin(t * 0.53 + s * 3) * 0.6 + Math.abs(Math.sin(t * 2.7 + s)) * 0.3,
        f.home.z + Math.cos(t * 0.29 + s * 5) * 1.2 + Math.cos(t * 2.3 + s) * 0.3,
      );
      // never through the glass: in front of the big window, and beside the side windows
      if (Math.abs(want.x) < 3.6 && want.z > -2.75) want.z = -2.75;
      if (Math.abs(want.x) < 3.65 && Math.abs(want.x) > 3.0 && want.z > -2.75) want.x = Math.sign(want.x) * 3.65;
      if (f.p.lengthSq() === 0) f.p.copy(want);
      f.v.subVectors(want, f.p);
      f.p.lerp(want, Math.min(1, dt * 3));
      o.position.copy(f.p);
      look.copy(f.p).add(f.v.lengthSq() > 1e-6 ? f.v : V(0, 0, 1));
      look.y = f.p.y;
      o.lookAt(look);
      o.scale.setScalar(0.042 * on);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = on > 0.01;
  });
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------- on the lake: ducks, and in winter swans
/** a bird sitting on the water, one unit long, facing +z: its body, its neck and head; a swan's neck is long */
function swimmerGeometry(swan: boolean, body: string, head: string) {
  const parts: THREE.BufferGeometry[] = [];
  const tint = (g: THREE.BufferGeometry, c: string) => {
    const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    g.deleteAttribute("uv");
    return g;
  };
  parts.push(tint(new THREE.SphereGeometry(0.5, 12, 8).scale(0.42, swan ? 0.32 : 0.36, 1).translate(0, 0.08, 0), body));
  if (swan) {
    const neck = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0.15, 0.3), V(0, 0.55, 0.34), V(0, 0.82, 0.28), V(0, 0.9, 0.4)]), 10, 0.05, 6);
    parts.push(tint(neck, body), tint(new THREE.SphereGeometry(0.07, 8, 6).translate(0, 0.9, 0.45), head));
    parts.push(tint(new THREE.ConeGeometry(0.035, 0.14, 6).rotateX(Math.PI / 2).translate(0, 0.88, 0.56), "#e07a2a"));
  } else {
    parts.push(tint(new THREE.SphereGeometry(0.13, 8, 6).scale(1, 1, 1.15).translate(0, 0.32, 0.36), head));
    parts.push(tint(new THREE.ConeGeometry(0.04, 0.14, 6).rotateX(Math.PI / 2).translate(0, 0.3, 0.52), "#d3a630"));
  }
  return mergeAll(parts);
}
function mergeAll(parts: THREE.BufferGeometry[]) {
  const P: number[] = [], N: number[] = [], C: number[] = [];
  for (const g of parts) {
    const ng = g.index ? g.toNonIndexed() : g;
    P.push(...(ng.attributes.position.array as Float32Array));
    N.push(...(ng.attributes.normal.array as Float32Array));
    C.push(...(ng.attributes.color.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
  return out;
}
/** the V a swimmer leaves behind it: two pale lines spreading back and fading */
function wakeTexture() {
  return canvasTexture(128, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (const s of [-1, 1]) {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(255,255,255,0.75)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.strokeStyle = g;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(w / 2, 6);
      c.quadraticCurveTo(w / 2 + s * w * 0.12, h * 0.4, w / 2 + s * w * 0.45, h);
      c.stroke();
    }
  }).texture;
}

function Swimmers({ season }: { season: Season }) {
  const swans = season === "winter";
  const { body, wakes, paths, n } = useMemo(() => {
    const n = swans ? 3 : 7, r = rng(swans ? 5 : 6);
    const geo = swans ? swimmerGeometry(true, "#f4f4f0", "#f4f4f0") : swimmerGeometry(false, "#7a6046", "#2f5b3a");
    const body = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    const wakeGeo = new THREE.PlaneGeometry(1, 2.4).rotateX(-Math.PI / 2).translate(0, 0, -1.25);
    const wakes = new THREE.InstancedMesh(wakeGeo, new THREE.MeshBasicMaterial({ map: wakeTexture(), transparent: true, depthWrite: false, opacity: 0.55 }), n);
    body.frustumCulled = wakes.frustumCulled = false;
    // each paddles slowly round its own loop near the near shore, the ducks in two little groups
    const paths = Array.from({ length: n }, (_, i) => ({
      c: V((swans ? -24 + i * 17 : (i < 4 ? -34 : 30) + (i % 4) * 3) + r() * 4, LAKE_Y + 0.02, -150 - r() * 22),
      R: 5 + r() * 5, w: (0.025 + r() * 0.02) * (r() < 0.5 ? -1 : 1), ph: r() * 6.3, lag: (i % 4) * 0.08,
    }));
    return { body, wakes, paths, n };
  }, [swans]);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), p: V(), q: V() }), []);
  const scale = swans ? 1.4 : 0.55;
  useFrame(() => {
    const t = TIME.value, { o, p, q } = tmp;
    for (let i = 0; i < n; i++) {
      const f = paths[i], a = t * f.w + f.ph - f.lag, a2 = a + 0.02 * Math.sign(f.w);
      p.set(f.c.x + Math.cos(a) * f.R, f.c.y, f.c.z + Math.sin(a) * f.R * 0.6);
      q.set(f.c.x + Math.cos(a2) * f.R, f.c.y, f.c.z + Math.sin(a2) * f.R * 0.6);
      o.position.copy(p);
      o.position.y += Math.sin(t * 1.3 + i) * 0.02;
      o.lookAt(q);
      o.scale.setScalar(scale);
      o.updateMatrix();
      body.setMatrixAt(i, o.matrix);
      o.position.y = f.c.y + 0.01;
      o.scale.set(scale * 1.6, 1, scale * 1.6);
      o.updateMatrix();
      wakes.setMatrixAt(i, o.matrix);
    }
    body.instanceMatrix.needsUpdate = wakes.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <primitive object={wakes} />
      <primitive object={body} />
    </>
  );
}

export default function Life({ season }: { season: Season }) {
  return (
    <>
      {BY_SEASON[season].map((k) => <Birds key={k} species={SPECIES[k]} />)}
      {(season === "spring" || season === "summer") && <Butterflies key={season} season={season} />}
      <Swimmers key={season === "winter" ? "swans" : "ducks"} season={season} />
    </>
  );
}
