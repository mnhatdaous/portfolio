"use client";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SKY, U, type Season } from "../lib/sky";
import { canvasTexture, rng } from "../lib/textures";
import { TIME, groundY } from "./view";

// The trees on the hillside: spruces and maples. A spruce is a trunk with tiers of drooping branches, each branch a
// card of needles on its twigs, round a darker core; a maple is a trunk forking into limbs, its crown clumps of leaf
// cards with gaps between them, or in winter bare twigs with snow along them. Leaves and needles are drawn on canvases;
// the light comes through them when the sun is behind.

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- what's drawn on the cards
/** a cluster of leaves, pale grey so the season's colour tints it: pointed leaves with a midrib, in every direction */
function leafTexture(seed: number) {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    const r = rng(seed);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 52; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * w * 0.4;
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
      const len = w * (0.06 + r() * 0.055), wid = len * (0.6 + r() * 0.3), l = Math.round(150 + r() * 105);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(r() * Math.PI * 2);
      ctx.fillStyle = `rgb(${l},${l},${l})`;
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.quadraticCurveTo(wid, -len * 0.35, wid * 0.62, len * 0.3);
      ctx.quadraticCurveTo(wid * 0.2, len * 0.62, 0, len * 0.72);
      ctx.quadraticCurveTo(-wid * 0.2, len * 0.62, -wid * 0.62, len * 0.3);
      ctx.quadraticCurveTo(-wid, -len * 0.35, 0, -len);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -len * 0.8);
      ctx.lineTo(0, len * 0.6);
      ctx.stroke();
      ctx.restore();
    }
  });
  return t.texture;
}

/** bare winter twigs, forking as they go, with snow lying along the tops of them */
function twigTexture(seed: number) {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    const r = rng(seed);
    ctx.clearRect(0, 0, w, h);
    const twig = (x: number, y: number, a: number, len: number, width: number, depth: number) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
      ctx.strokeStyle = "rgb(70,62,56)";
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      // snow on the upper side
      ctx.strokeStyle = "rgb(250,252,255)";
      ctx.lineWidth = width * 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y - width * 0.7);
      ctx.lineTo(x1, y1 - width * 0.7);
      ctx.stroke();
      if (depth > 0) for (let k = 0; k < 2; k++) twig(x1, y1, a + (k ? 0.5 : -0.5) + (r() - 0.5) * 0.5, len * (0.62 + r() * 0.2), width * 0.7, depth - 1);
    };
    for (let i = 0; i < 6; i++) twig(w / 2 + (r() - 0.5) * 30, h * 0.95, -Math.PI / 2 + (r() - 0.5) * 1.6, h * 0.22, 4, 4);
  });
  return t.texture;
}

/** a spruce branch from the trunk (left) to its tip (right): a twig, side twigs off it and twigs off those, every one
 * thick with needles, so the spray is dense enough to stay solid seen from far off */
export function needleTexture(seed: number) {
  const t = canvasTexture(256, 128, (ctx, w, h) => {
    const r = rng(seed);
    ctx.clearRect(0, 0, w, h);
    const twig = (x0: number, y0: number, a: number, len: number, width: number, depth: number) => {
      const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
      const n = Math.floor(len / 1.6);
      for (let i = 0; i < n; i++) {
        const k = i / n, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, nl = (8 + r() * 7) * (1 - k * 0.45) * (0.65 + width * 0.12);
        for (const s of [-1, 1]) {
          const na = a + s * (0.65 + r() * 0.45), l = Math.round(120 + r() * 125);
          ctx.strokeStyle = `rgb(${l},${l},${l})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(na) * nl, y + Math.sin(na) * nl);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = "rgb(58,52,46)";
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      if (depth > 0) {
        for (let k = 0; k < 7; k++) {
          const at = 0.1 + k * 0.12 + r() * 0.04;
          twig(x0 + (x1 - x0) * at, y0 + (y1 - y0) * at, a + (k % 2 ? 1 : -1) * (0.5 + r() * 0.3), len * (0.5 - at * 0.3), width * 0.6, depth - 1);
        }
      }
    };
    twig(2, h / 2, 0, w - 8, 3.2, 2);
  });
  return t.texture;
}

// ---------------------------------------------------------------- the foliage's material
/** Lambert with vertex colours (darker deep inside), a leafy speckle, a slow sway, snow on what faces up in winter
 * (outdoors), and the sun's light coming through when it's behind them. With a map, the leaves' shapes are cut out of
 * the cards. It's for instanced meshes. */
export function foliage(sway: number, leaf: number, map?: THREE.Texture, outdoors = true) {
  const m = new THREE.MeshLambertMaterial({ color: "#ffffff", vertexColors: true, side: THREE.DoubleSide, map: map ?? null, alphaTest: map ? 0.4 : 0 });
  const uSway = { value: sway }, uLeafScale = { value: leaf };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: TIME, uSway, uLeafScale, uSnow: outdoors ? U.snow : { value: 0 }, uSun: { value: SKY.sun }, uSunVis: U.sunVis });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime, uSway, uLeafScale;\nvarying vec3 vLeaf, vWPos;\nvarying float vUp;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec3 ip = instanceMatrix[3].xyz;
        float ph = ip.x * .37 + ip.z * .23;
        transformed += vec3(sin(uTime * 1.3 + ph), 0., cos(uTime * 1.05 + ph * 1.3)) * uSway * (position.y + 1.);
        vLeaf = ip * .21 + position * uLeafScale;
        vUp = normalize((modelMatrix * instanceMatrix * vec4(objectNormal, 0.)).xyz).y;
        vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform float uSnow, uSunVis;
        uniform vec3 uSun;
        varying vec3 vLeaf, vWPos;
        varying float vUp;
        float lh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float ln(vec3 x){
          vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(lh(i), lh(i + vec3(1., 0., 0.)), f.x), mix(lh(i + vec3(0., 1., 0.)), lh(i + vec3(1., 1., 0.)), f.x), f.y),
                     mix(mix(lh(i + vec3(0., 0., 1.)), lh(i + vec3(1., 0., 1.)), f.x), mix(lh(i + vec3(0., 1., 1.)), lh(i + vec3(1., 1., 1.)), f.x), f.y), f.z);
        }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        float leaf = ln(vLeaf * 4.) * .55 + ln(vLeaf * 10.) * .45;
        diffuseColor.rgb *= .7 + .55 * leaf;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .96, 1.), uSnow * smoothstep(.2, .7, vUp) * (.65 + .35 * leaf));`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        // the sun through the leaves, when you look toward it
        float through = pow(max(dot(normalize(vWPos - cameraPosition), uSun), 0.), 5.) * uSunVis * (1. - uSnow * .7);
        outgoingLight += diffuseColor.rgb * through * vec3(1., .92, .7) * .9;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (map ? "foliage-card" : "foliage");
  return m;
}

// ---------------------------------------------------------------- the shapes, each in a tree one unit tall
/** a colour attribute: a shade per vertex */
function shadeVertices(g: THREE.BufferGeometry, shade: (i: number) => number) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.fill(shade(i), i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

/** a mesh from arrays */
function build(pos: number[], nor: number[], uv: number[], col: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** a spruce's core: a trunk, and tiers of short open cones with stars for rims, well inside the branches and stopping
 * short of the top. Dark, so it reads as the shade among the branches, and fills what they leave open. */
export function spruceCore(seed: number) {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [];
  parts.push(shadeVertices(new THREE.CylinderGeometry(0.008, 0.022, 0.92, 6).translate(0, 0.46, 0), () => 0.32));
  const tiers = 8;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), rad = (0.13 * Math.pow(1 - t * 0.85, 1.1) + 0.012) * 0.5, h = 0.13 - t * 0.05, y = 0.13 + t * 0.62;
    const seg = 2 * (6 + Math.floor(r() * 3)), cols = seg + 1;
    const reach = Array.from({ length: seg }, (_, c) => (c % 2 ? 0.55 + r() * 0.12 : 0.9 + r() * 0.3));
    const g = new THREE.ConeGeometry(rad, h, seg, 2, true);
    const p = g.attributes.position;
    for (let row = 1; row < 3; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col, c = col % seg, sc = row === 2 ? reach[c] : 0.75 + 0.25 * reach[c];
        p.setXYZ(i, p.getX(i) * sc, p.getY(i) - (row === 2 ? 0.03 : 0), p.getZ(i) * sc);
      }
    }
    shadeVertices(g, (i) => (Math.floor(i / cols) === 0 ? 0.22 : 0.34));
    g.rotateY(r() * Math.PI * 2).translate(0, y + h / 2, 0);
    g.deleteAttribute("uv");
    g.computeVertexNormals();
    parts.push(g);
  }
  parts.forEach((g) => g.attributes.uv && g.deleteAttribute("uv"));
  return mergeGeometries(parts)!;
}

/** a spruce's branches: tiers of them all the way up, longest at the bottom, each a spray of needles that runs out
 * from the trunk, sags, and lifts a little at the tip; each is two cards crossed along its length, turned a bit so they
 * don't all lie flat, and a leader of needles stands at the top */
export function spruceBranches(seed: number) {
  const r = rng(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  /** a strip through three cross-sections: [where along it, the centre, half its width there, how far out] */
  const strip = (secs: [number, THREE.Vector3, number][], across: THREE.Vector3, n0: THREE.Vector3, shade: (u: number) => number) => {
    const first = pos.length / 3;
    for (const [u, c, half] of secs) {
      for (const sgn of [-1, 1]) {
        const p = c.clone().addScaledVector(across, sgn * half);
        pos.push(p.x, p.y, p.z);
        nor.push(n0.x, n0.y, n0.z);
        uv.push(u, sgn < 0 ? 0 : 1);
        const ao = shade(u);
        col.push(ao, ao, ao);
      }
    }
    for (let s = 0; s < secs.length - 1; s++) {
      const a = first + s * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  const tiers = 20;
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = 0.12 + t * 0.78 + (r() - 0.5) * 0.015;
    const R = (0.15 * Math.pow(1 - t, 1.05) + 0.02) * (0.92 + r() * 0.16);
    const n = Math.max(5, Math.round(11 - t * 5 + r() * 2));
    for (let b = 0; b < n; b++) {
      const yaw = (b / n) * Math.PI * 2 + r() * 0.55 + k * 0.7;
      const len = R * (0.85 + r() * 0.32), wid = (0.04 + R * 0.5) * (0.85 + r() * 0.3);
      const sag = (0.1 + 0.3 * (1 - t)) * len, roll = (r() - 0.5) * 1.2;
      const out = V(Math.sin(yaw), 0, Math.cos(yaw));
      const n0 = out.clone().multiplyScalar(0.7).add(V(0, 0.7, 0)).normalize();
      const secs: [number, THREE.Vector3, number][] = ([[0, 0, 0.5], [0.62, -sag, 1], [1, -sag * 0.72, 0.7]] as const).map(([u, dy, ws]) => [u, V(0, y + dy, 0).addScaledVector(out, 0.006 + u * len), (wid * ws) / 2]);
      const shade = (u: number) => (0.45 + 0.62 * u) * (0.85 + 0.2 * t);
      for (const turn of [0, Math.PI / 2]) strip(secs, V(Math.cos(yaw), 0, -Math.sin(yaw)).applyAxisAngle(out, roll + turn), n0, shade);
    }
  }
  // the leader: a short spray standing up from the top
  const top: [number, THREE.Vector3, number][] = [[0, V(0, 0.84, 0), 0.02], [0.6, V(0, 0.94, 0), 0.026], [1, V(0, 1.02, 0), 0.012]];
  for (const across of [V(1, 0, 0), V(0, 0, 1)]) strip(top, across, V(0, 1, 0), () => 0.95);
  return build(pos, nor, uv, col, idx);
}

/** a maple's crown: clumps of leaf cards round an egg about 0.84 across and 0.62 tall, centred 0.66 up, with gaps
 * between the clumps. Each card's normal is the egg's, so the crown shades as one soft mass; deeper and lower is
 * darker. */
const CROWN = { y: 0.66, rx: 0.42, ry: 0.31 };
function mapleCrown(seed: number) {
  const r = rng(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const C = V(0, CROWN.y, 0), rnd = () => V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(2);
  const clumps = 11 + Math.floor(r() * 4);
  for (let c = 0; c < clumps; c++) {
    const u = r() * Math.PI * 2, w = Math.acos(1 - r() * 1.7);
    const dir = V(Math.sin(w) * Math.cos(u), Math.cos(w), Math.sin(w) * Math.sin(u));
    const at = C.clone().add(V(dir.x * CROWN.rx * 0.66, dir.y * CROWN.ry * 0.6, dir.z * CROWN.rx * 0.66));
    const rad = 0.12 + r() * 0.07, n = 11 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      let off = rnd();
      while (off.lengthSq() > 1) off = rnd();
      const p = at.clone().addScaledVector(off, rad).addScaledVector(dir, rad * 0.3);
      const s = 0.15 + r() * 0.09;
      const face = p.clone().sub(C).normalize().add(rnd().multiplyScalar(0.55)).normalize();
      const a = V(0, 1, 0).cross(face);
      if (a.lengthSq() < 1e-4) a.set(1, 0, 0);
      a.normalize().applyAxisAngle(face, r() * Math.PI * 2);
      const b = face.clone().cross(a);
      const first = pos.length / 3;
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = p.clone().addScaledVector(a, (su * s) / 2).addScaledVector(b, (sv * s) / 2);
        pos.push(q.x, q.y, q.z);
        const e = V((q.x - C.x) / CROWN.rx, (q.y - C.y) / CROWN.ry, (q.z - C.z) / CROWN.rx);
        const nv = e.clone().normalize().multiplyScalar(0.8).addScaledVector(face, 0.2).normalize();
        nor.push(nv.x, nv.y, nv.z);
        uv.push((su + 1) / 2, (sv + 1) / 2);
        const ao = 0.5 + 0.38 * THREE.MathUtils.smoothstep(e.y, -0.9, 0.9) + 0.2 * Math.min(1, e.length());
        col.push(ao, ao, ao);
      }
      idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  return build(pos, nor, uv, col, idx);
}

/** a maple's trunk forking into limbs, and the limbs into branches, reaching up into the crown */
function mapleWood(seed: number) {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [];
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 6, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    parts.push(g.translate(mid.x, mid.y, mid.z));
  };
  const fork = V((r() - 0.5) * 0.04, 0.4, (r() - 0.5) * 0.04);
  limb(V(0, -0.05, 0), fork, 0.034, 0.022);
  const n = 4;
  for (let k = 0; k < n; k++) {
    const yaw = (k / n) * Math.PI * 2 + r() * 0.6, out = 0.15 + r() * 0.1;
    const mid = fork.clone().add(V(Math.sin(yaw) * out, 0.17 + r() * 0.12, Math.cos(yaw) * out));
    limb(fork, mid, 0.018, 0.011);
    for (let j = 0; j < 2; j++) {
      const y2 = yaw + (j ? 0.55 : -0.55) + (r() - 0.5) * 0.3, reach = 0.11 + r() * 0.08;
      limb(mid, mid.clone().add(V(Math.sin(y2) * reach, 0.09 + r() * 0.1, Math.cos(y2) * reach)), 0.01, 0.004);
    }
  }
  return mergeGeometries(parts)!;
}

// ---------------------------------------------------------------- where they stand
type Spot = { a: number; r: number; h: number; kind: "fir" | "maple"; crown?: number };
// the trees that frame the window, placed by hand: tall firs either side, a big maple below, a little left of centre
const FRAMING: Spot[] = [
  { a: -0.78, r: 15, h: 20, kind: "fir" }, { a: -1.12, r: 14, h: 16, kind: "fir" }, { a: -0.58, r: 25, h: 17, kind: "fir" },
  { a: -1.5, r: 19, h: 7, kind: "maple" }, { a: -1.82, r: 19, h: 16, kind: "fir" },
  { a: 0.72, r: 16, h: 21, kind: "fir" }, { a: 1.05, r: 14.5, h: 17, kind: "fir" }, { a: 0.5, r: 28, h: 16, kind: "fir" },
  { a: 1.42, r: 19, h: 7, kind: "maple" }, { a: 1.78, r: 18, h: 15, kind: "fir" },
  { a: -0.22, r: 21, h: 8, kind: "maple", crown: 1.35 }, { a: 0.18, r: 25, h: 7, kind: "maple" }, { a: 0.02, r: 18, h: 6, kind: "maple" },
];
/** the maples through the year: fresh green and blossom in spring, deep green in summer, turning in autumn; in winter
 * bare, with snow on the twigs */
const MAPLE: Record<Season, THREE.Color[]> = Object.fromEntries(Object.entries({
  autumn: ["#d9822b", "#e6a640", "#c0602a", "#e8c35a", "#cf7a2e", "#b9552c", "#9aa54a", "#d99a3a"],
  spring: ["#9cc75a", "#8dbb4f", "#f2b6c6", "#a9cf6a", "#7fae4a", "#f6d3dc", "#b5d77a", "#93c25c"],
  summer: ["#4f7f34", "#5a8a3a", "#46752f", "#6a9644", "#3f6b2c", "#58883c", "#4b7a35", "#62903f"],
  winter: ["#e9e4de", "#e2ddd6", "#ece8e2", "#dcd6cf", "#e6e1da", "#efebe5", "#d8d2cb", "#e4dfd8"],
}).map(([k, v]) => [k, v.map((h) => new THREE.Color(h))])) as Record<Season, THREE.Color[]>;
const FIR = ["#34553f", "#3a5c45", "#2f4e3a", "#41624a"].map((h) => new THREE.Color(h));
const EYE_Y = 1.42;

/** in front of the window, trees stay below the line of the far shore so the view stays open */
function maxHeight(a: number, r: number, ground: number) {
  if (Math.abs(a) > 0.6 || r > 50) return Infinity;
  return EYE_Y - r * Math.tan(0.14) - ground;
}

// ---------------------------------------------------------------- the trees
export function Trees({ season: now }: { season: Season }) {
  const { meshes, crowns, crownMat, textures } = useMemo(() => {
    const r = rng(41);
    const spots: Spot[] = [...FRAMING];
    // the rest of the hillside: thicker at the sides, thinning out among the houses
    for (let k = 0; k < 1200 && spots.length < 300; k++) {
      const a = (r() - 0.5) * 3.9, rad = 13 + r() * 85;
      const side = Math.min(1, Math.abs(a) / 0.9);
      if (r() > 0.3 + side * 0.55 - (rad > 45 ? 0.12 : 0)) continue;
      const x = Math.sin(a) * rad, z = -Math.cos(a) * rad;
      if (spots.some((t) => (Math.sin(t.a) * t.r - x) ** 2 + (-Math.cos(t.a) * t.r - z) ** 2 < (rad < 30 ? 20 : 26))) continue;
      const fir = r() < (rad > 45 ? 0.6 : 0.42);
      const cap = maxHeight(a, rad, groundY(x, z));
      const h = Math.min(cap, fir ? 8 + r() * 11 : 5 + r() * 4);
      if (h < 3.5) continue;
      spots.push({ a, r: rad, kind: fir ? "fir" : "maple", h });
    }

    const o = new THREE.Object3D(), out: THREE.Object3D[] = [];
    const firs = spots.filter((t) => t.kind === "fir"), maples = spots.filter((t) => t.kind === "maple");
    const textures = { leaf: leafTexture(5), twig: twigTexture(6), needles: needleTexture(7) };

    // spruces, in three shapes: a dark core and the branches round it
    const coreMat = foliage(0.004, 3), branchMat = foliage(0.004, 3, textures.needles);
    [11, 12, 13].forEach((seed, v, all) => {
      const mine = firs.filter((_, i) => i % all.length === v);
      const core = spruceCore(seed), branches = spruceBranches(seed + 10);
      const cm = new THREE.InstancedMesh(core, coreMat, mine.length), bm = new THREE.InstancedMesh(branches, branchMat, mine.length);
      mine.forEach((t, i) => {
        const x = Math.sin(t.a) * t.r, z = -Math.cos(t.a) * t.r, w = 0.9 + r() * 0.25, y0 = groundY(x, z) - 0.3;
        o.position.set(x, y0, z);
        o.rotation.set((r() - 0.5) * 0.04, r() * 6.28, (r() - 0.5) * 0.04);
        o.scale.set(t.h * w, t.h, t.h * w);
        o.updateMatrix();
        cm.setMatrixAt(i, o.matrix);
        bm.setMatrixAt(i, o.matrix);
        const c = FIR[Math.floor(r() * FIR.length)].clone().offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.05);
        cm.setColorAt(i, c);
        bm.setColorAt(i, c);
      });
      out.push(cm, bm);
    });

    // maples: four crowns to choose from, and their trunks; each crown keeps its own pick of colour for the season
    const crowns: { mesh: THREE.InstancedMesh; pick: number[]; dh: number[]; dl: number[] }[] = [];
    const crownMat = foliage(0.006, 2.4, textures.leaf);
    const woodGeo = mapleWood(31), wood = new THREE.InstancedMesh(woodGeo, new THREE.MeshLambertMaterial({ color: "#4a3a2e" }), maples.length);
    [21, 22, 23, 24].forEach((seed, v, all) => {
      const mine = maples.map((t, i) => ({ t, i })).filter(({ i }) => i % all.length === v);
      const mesh = new THREE.InstancedMesh(mapleCrown(seed), crownMat, mine.length);
      const crown = { mesh, pick: [] as number[], dh: [] as number[], dl: [] as number[] };
      crowns.push(crown);
      mine.forEach(({ t, i }, j) => {
        const x = Math.sin(t.a) * t.r, z = -Math.cos(t.a) * t.r, y0 = groundY(x, z) - 0.3;
        const k = t.crown ?? 1, yaw = r() * 6.28, sx = 0.9 + r() * 0.2, sy = 0.9 + r() * 0.2;
        o.position.set(x, y0, z);
        o.rotation.set(0, yaw, 0);
        o.scale.setScalar(t.h);
        o.updateMatrix();
        wood.setMatrixAt(i, o.matrix);
        // the crown, as big as the tree (wider for the big one below the window), on the same trunk
        o.scale.set(t.h * k * sx, t.h * k * sy, t.h * k * sx);
        o.position.set(x, y0 + t.h * (1 - k) * CROWN.y, z);
        o.updateMatrix();
        mesh.setMatrixAt(j, o.matrix);
        crown.pick.push(r());
        crown.dh.push((r() - 0.5) * 0.02);
        crown.dl.push((r() - 0.5) * 0.06);
      });
      out.push(mesh);
    });
    out.push(wood);
    return { meshes: out, crowns, crownMat, textures };
  }, []);

  // the season: the maples' colours, and in winter their leaves are gone and snow lies on the twigs
  useEffect(() => {
    const pal = MAPLE[now], c = new THREE.Color();
    crowns.forEach(({ mesh, pick, dh, dl }) => {
      pick.forEach((p, j) => {
        c.copy(pal[Math.floor(p * pal.length)]).offsetHSL(dh[j], 0, dl[j]);
        mesh.setColorAt(j, c);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    crownMat.map = now === "winter" ? textures.twig : textures.leaf;
    crownMat.needsUpdate = true;
  }, [crowns, crownMat, textures, now]);

  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}
