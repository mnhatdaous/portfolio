"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SKY, U, useSeason, type Season } from "../lib/sky";
import { rng } from "../lib/textures";
import Life from "./Life";
import OccasionsOutside from "./OccasionsOutside";
import { Trees } from "./Trees";
import { POINT_SCALE, TIME, groundY } from "./view";

// The view: a hillside of maples and firs running down to a lakeside town, the lake, and snowy mountains under soft
// streaks of cloud. It keeps the room's time and season (lib/sky.ts): through the day the sky, the light on the
// mountains and the lake change, at night the stars and the moon come out and the town's windows light up; through
// the year the maples and the hillside change, snow comes down the mountains in winter, and the air carries snow,
// falling leaves, blossom or, on summer nights, fireflies. It all sits within 215 m so depth stays precise; from that
// far, walking round the room moves it by under a degree, which reads as far away.

/** toward the sun, wherever the time of day has it */
export const SUN = SKY.sun;
const LAKE_Y = -14;
const SKY_R = 215;

const NOISE = /* glsl */ `
  float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise1(float x){ float i = floor(x), f = fract(x); return mix(hash11(i), hash11(i + 1.), f * f * (3. - 2. * f)); }
  float noise2(vec2 p){
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), u.x), mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), u.x), u.y);
  }
  float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * noise2(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; } return v; }
`;
const VERT_WORLD = /* glsl */ `
  varying vec3 vPos;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;

const col = (hex: string) => ({ value: new THREE.Color(hex) });


// ---------------------------------------------------------------- the sky
function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: TIME, uSun: { value: SKY.sun }, uMoon: { value: SKY.moon }, uLit: { value: SKY.light },
      uZenith: { value: SKY.zenith }, uMid: { value: SKY.mid }, uHorizon: { value: SKY.horizon },
      uCloud: { value: SKY.cloud }, uCloudShade: { value: SKY.cloudShade }, uGlow: { value: SKY.glow },
      uGlowK: U.glowK, uStars: U.stars, uSunVis: U.sunVis, uMoonVis: U.moonVis,
    },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: NOISE + /* glsl */ `
      uniform float uTime, uGlowK, uStars, uSunVis, uMoonVis;
      uniform vec3 uSun, uMoon, uLit, uZenith, uMid, uHorizon, uCloud, uCloudShade, uGlow;
      varying vec3 vDir;
      float hash13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){
        vec3 d = normalize(vDir);
        float e = max(d.y, 0.);
        vec3 c = mix(uHorizon, uMid, smoothstep(.0, .22, e));
        c = mix(c, uZenith, smoothstep(.2, .8, e));
        // stars, fewer toward the horizon, each twinkling at its own pace
        vec3 sp = d * 260.;
        float sh = hash13(floor(sp));
        float star = step(.995, sh) * smoothstep(.42, .06, length(fract(sp) - .5)) * (.6 + .4 * sin(uTime * (1.3 + sh * 3.) + sh * 70.));
        c += vec3(1., .97, .9) * star * uStars * smoothstep(.015, .12, e) * (.45 + (sh - .995) * 200.);
        // the moon, its darker seas, and a halo round it
        float m = dot(d, uMoon);
        vec3 t1 = normalize(cross(uMoon, vec3(0., 1., .001))), t2 = cross(t1, uMoon);
        float seas = fbm(vec2(dot(d, t1), dot(d, t2)) * 70. + 4.);
        c = mix(c, vec3(.97, .95, .88) * (.78 + .3 * smoothstep(.35, .7, seas)), smoothstep(.99925, .99942, m) * uMoonVis);
        c += vec3(.5, .58, .78) * pow(max(m, 0.), 500.) * .5 * uMoonVis;
        // the glow round the sun, and along the horizon on its side as it rises and sets, and the sun itself
        float s = max(dot(d, uSun), 0.);
        c += uGlow * (pow(s, 5.) * .14 + pow(s, 40.) * .3) * uSunVis;
        float toward = max(dot(normalize(d.xz + vec2(1e-4)), normalize(uSun.xz + vec2(1e-4))), 0.);
        c += uGlow * uGlowK * pow(toward, 3.) * (1. - smoothstep(.0, .4, e));
        c = mix(c, max(uGlow, vec3(.85)) * 1.6, smoothstep(.99955, .99972, s) * uSunVis);
        // streaks of cloud on a layer overhead, bunching up toward the horizon
        vec2 p = d.xz / (e + .08);
        p.x += uTime * .005;
        vec2 q = p * vec2(.3, 1.2);
        float n = fbm(q + fbm(q * .7 + 3.1) * 1.3);
        float cover = smoothstep(.54, .74, n) * smoothstep(.0, .07, e);
        // thick parts are darker underneath; thin edges and the side toward the light are bright
        float l = max(dot(d, uLit), 0.);
        vec3 cloud = mix(uCloud, uCloudShade, smoothstep(.62, .86, n) * (1. - l * .5));
        cloud = mix(cloud, uHorizon, (1. - smoothstep(.0, .14, e)) * .55);
        c = mix(c, cloud, cover);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  }), []);
  return <mesh material={mat}><sphereGeometry args={[SKY_R, 64, 32]} /></mesh>;
}

// ---------------------------------------------------------------- mountains and hills: ridgelines on cylinders
type RidgeDef = { r: number; amp: number; freq: number; jag: number; seed: number; snow?: number; lit: string; shade: string; haze: number; forest?: number; sides?: number; trees?: number };
type RidgeSeason = { lit?: string; shade?: string; snow?: number };
const RIDGES: RidgeDef[] = [
  // the snowy range across the lake
  { r: 205, amp: 44, freq: 1.8, jag: 0.85, seed: 3, snow: 6, lit: "#a3afc0", shade: "#59657d", haze: 0.06, trees: 12 },
  // forested hills on the far shore
  { r: 193, amp: 12, freq: 3.6, jag: 0.15, seed: 11, lit: "#6d8784", shade: "#465e5f", haze: 0.16, forest: 1 },
  // nearer hills that close the view in at either side
  { r: 150, amp: 36, freq: 2.2, jag: 0.25, seed: 23, lit: "#7f8b55", shade: "#4c5c3a", haze: 0.14, forest: 1, sides: 1 },
];
/** what the seasons do to each ridge: the snowline comes down in winter and goes up in summer, the hills turn green
 * in spring and summer, white under the trees in winter */
const RIDGE_SEASON: Record<Season, RidgeSeason[]> = {
  autumn: [{}, {}, {}],
  spring: [{ snow: 9 }, { lit: "#6f8f78", shade: "#46624f" }, { lit: "#7f9f55", shade: "#4f6a37" }],
  summer: [{ snow: 17 }, { lit: "#5f8370", shade: "#3d5a4a" }, { lit: "#5e8a3e", shade: "#3a5a2a" }],
  winter: [{ snow: -4 }, { snow: -40, lit: "#7d8f8c", shade: "#4c5d5d" }, { snow: -40, lit: "#86927c", shade: "#526050" }],
};

function Ridge({ d, season }: { d: RidgeDef; season: Season }) {
  const base = LAKE_Y - 1, H = d.amp + 2;
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: base }, uAmp: { value: d.amp }, uFreq: { value: d.freq }, uJag: { value: d.jag }, uSeed: { value: d.seed },
      uSnow: { value: d.snow ?? 999 }, uHaze: { value: d.haze }, uForest: { value: d.forest ?? 0 }, uSides: { value: d.sides ?? 0 },
      uTreeline: { value: base + (d.trees ?? -99) }, uWood: col("#33463a"),
      uLit: col(d.lit), uShade: col(d.shade), uSnowLit: col("#eef2f7"), uSnowShade: col("#b6c3d6"),
      uHazeC: { value: SKY.haze }, uTint: { value: SKY.tint }, uLight: { value: SKY.light },
    },
    vertexShader: VERT_WORLD,
    fragmentShader: NOISE + /* glsl */ `
      uniform float uBase, uAmp, uFreq, uJag, uSeed, uSnow, uHaze, uForest, uSides, uTreeline;
      uniform vec3 uLit, uShade, uSnowLit, uSnowShade, uHazeC, uTint, uLight, uWood;
      varying vec3 vPos;
      float ridge(float x, int octaves){
        float h = 0., a = .55, f = 1.;
        for (int i = 0; i < 6; i++){
          if (i >= octaves) break;
          float n = noise1(x * f + uSeed + float(i) * 13.7);
          float r = 1. - abs(n * 2. - 1.);
          h += mix(n, r * r, uJag) * a;
          f *= 2.03; a *= .46;
        }
        return h;
      }
      float heightAt(float az, int octaves){
        float side = mix(1., smoothstep(.45, 1.25, abs(az)), uSides);
        return uBase + uAmp * ridge(az * uFreq, octaves) * side;
      }
      // the mountainside as a height field: sharp spurs and the gullies between them, wandering and branching as they
      // run down from the ridgeline (ridged noise, its coordinates warped)
      float face(vec2 p){
        p += vec2(fbm(p * .5 + 3.1), fbm(p * .5 + 8.7)) * .35;
        float v = 0., a = .55, f = 1.;
        for (int i = 0; i < 4; i++){
          float n = 1. - abs(noise2(p * f + float(i) * 5.3) * 2. - 1.);
          v += n * n * a;
          f *= 2.1; a *= .48;
        }
        return v;
      }
      void main(){
        float az = atan(vPos.x, -vPos.z);
        float h = heightAt(az, 6), y = vPos.y;
        if (y > h) discard;
        float rr = length(vPos.xz), below = h - y;
        // the frame on the cylinder: in toward the room, along the range, up
        vec3 inward = -normalize(vec3(vPos.x, 0., vPos.z)), up = vec3(0., 1., 0.), along = normalize(cross(up, inward));
        // the face's shape, in metres along the range and up it; the features scale with the range
        vec2 q = vec2(az * rr, y - uBase) * (1.9 / uAmp) * vec2(1., .45);
        float e = .05, f0 = face(q), fx = (face(q + vec2(e, 0.)) - f0) / e, fy = (face(q + vec2(0., e)) - f0) / e;
        // the slope leans back from us, steeper under the ridgeline, and tilts with the ridge where it rises or falls
        float dA = 5. / rr, slope = (heightAt(az + dA, 3) - heightAt(az - dA, 3)) / 10.;
        float near = exp(-below / (uAmp * .22));
        vec3 n = normalize(inward * 1.1 + up * (.85 - .35 * near) - along * (slope * near * 2. + fx * .55) - up * fy * .35);
        // lit by the sun (or the moon), with light from the sky all round; the hour's colour comes with uTint
        float lit = clamp(dot(n, uLight) * .85 + .32 + (f0 - .45) * .25, 0., 1.);
        vec3 c = mix(uShade, uLit, lit);
        // rock in bands and patches
        c *= .9 + .2 * fbm(vec2(az * rr * .05, y * .3));
        // forest up the foot of the range, ragged at its edge and climbing the gullies
        float tl = uTreeline + (fbm(vec2(az * rr * .03, 1.7)) - .5) * 10. - (f0 - .5) * 6.;
        float wood = smoothstep(tl + 1.2, tl - 1.2, y);
        c = mix(c, uWood * (.55 + .6 * lit), wood);
        float trees = smoothstep(.5, .8, fbm(vec2(az * rr * .4, y * .45)));
        c *= 1. - uForest * trees * .3;
        // snow on the upper slopes, lying where the ground is gentle enough to hold it, deep in the gullies
        float line = uSnow + (fbm(vec2(az * rr * .02, 3.)) - .5) * 12.;
        float snow = smoothstep(line - 1.5, line + 1.5, y + (.5 - f0) * 10.) * smoothstep(.12, .45, n.y + .25 - f0 * .2);
        snow *= smoothstep(1., 7., h - line);
        snow *= 1. - uForest * smoothstep(.45, .75, trees) * .75;
        snow *= 1. - wood * .7;
        c = mix(c, mix(uSnowShade, uSnowLit, lit), snow);
        // the light of the hour: warm at sunrise and sunset, dark blue at night
        c *= uTint;
        // haze, thicker low down where the air over the lake is
        float low = 1. - smoothstep(uBase, uBase + uAmp * .45, y);
        c = mix(c, uHazeC, clamp(uHaze + low * .28, 0., 1.));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
  }), [d, base]);
  useEffect(() => {
    const k = RIDGE_SEASON[season][RIDGES.indexOf(d)] ?? {};
    mat.uniforms.uLit.value.set(k.lit ?? d.lit);
    mat.uniforms.uShade.value.set(k.shade ?? d.shade);
    mat.uniforms.uSnow.value = k.snow ?? d.snow ?? 999;
  }, [mat, d, season]);
  return (
    <mesh position={[0, base + H / 2, 0]} material={mat}>
      <cylinderGeometry args={[d.r, d.r, H, 512, 1, true]} />
    </mesh>
  );
}

// ---------------------------------------------------------------- the lake
/** the lake's colour in each season: a touch colder in winter */
const LAKE_SEASON: Record<Season, [number, number, number]> = { spring: [1, 1, 1], summer: [0.97, 1, 1.02], autumn: [1, 1, 1], winter: [0.9, 0.96, 1.06] };

/** the two ridges the lake mirrors, as their shaders draw them (the snowy range, the wooded hills in front of it) */
const MIRROR = /* glsl */ `
  float ridgeOf(float x, float seed, float jag, int octaves){
    float h = 0., a = .55, f = 1.;
    for (int i = 0; i < 6; i++){
      if (i >= octaves) break;
      float n = noise1(x * f + seed + float(i) * 13.7);
      float r = 1. - abs(n * 2. - 1.);
      h += mix(n, r * r, jag) * a;
      f *= 2.03; a *= .46;
    }
    return h;
  }
  float rangeH(float az){ return ${(LAKE_Y - 1).toFixed(1)} + ${RIDGES[0].amp.toFixed(1)} * ridgeOf(az * ${RIDGES[0].freq.toFixed(2)}, ${RIDGES[0].seed.toFixed(1)}, ${RIDGES[0].jag.toFixed(2)}, 5); }
  float hillsH(float az){ return ${(LAKE_Y - 1).toFixed(1)} + ${RIDGES[1].amp.toFixed(1)} * ridgeOf(az * ${RIDGES[1].freq.toFixed(2)}, ${RIDGES[1].seed.toFixed(1)}, ${RIDGES[1].jag.toFixed(2)}, 4); }
`;

function Lake({ season }: { season: Season }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: TIME, uLit: { value: SKY.light }, uNear: { value: SKY.near }, uFar: { value: SKY.far }, uShore: { value: SKY.shore },
      uGlint: { value: SKY.glint }, uGlintK: U.glintK, uDay: U.day, uSeason: { value: new THREE.Color(1, 1, 1) },
      uZenith: { value: SKY.zenith }, uMid: { value: SKY.mid }, uHorizon: { value: SKY.horizon }, uHazeC: { value: SKY.haze }, uTint: { value: SKY.tint },
      uRange: col(RIDGES[0].lit), uHills: col(RIDGES[1].shade), uWood: col("#33463a"), uSnowLine: { value: RIDGES[0].snow ?? 999 },
    },
    vertexShader: VERT_WORLD,
    fragmentShader: NOISE + MIRROR + /* glsl */ `
      uniform float uTime, uGlintK, uDay, uSnowLine;
      uniform vec3 uLit, uNear, uFar, uShore, uGlint, uSeason, uZenith, uMid, uHorizon, uHazeC, uTint, uRange, uHills, uWood;
      varying vec3 vPos;
      void main(){
        float r = length(vPos.xz);
        vec3 v = normalize(vPos - cameraPosition);
        // the surface: two sets of slow ripples crossing, finer the further off
        vec2 w = vPos.xz;
        float k = mix(1., .35, smoothstep(40., 180., r));
        vec2 g = vec2(noise2(w * vec2(.09, .45) + vec2(0., uTime * .22)) - .5, noise2(w * vec2(.4, .1) + vec2(uTime * .17, 3.)) - .5);
        g += vec2(noise2(w * vec2(.35, 1.6) + uTime * .5) - .5, noise2(w * vec2(1.4, .3) - uTime * .4) - .5) * .5;
        vec3 n = normalize(vec3(g.x * .09 * k, 1., g.y * .09 * k));
        // what it mirrors: the sky, or the hills and the mountains where the reflected ray runs under their skyline
        vec3 rd = reflect(v, n);
        float az = atan(rd.x, -rd.z), te = rd.y / max(length(rd.xz), 1e-3);
        vec3 refl = mix(uHorizon, uMid, smoothstep(0., .2, rd.y));
        refl = mix(refl, uZenith, smoothstep(.2, .8, rd.y));
        float toRange = max(${RIDGES[0].r.toFixed(1)} - r, 12.), toHills = max(${RIDGES[1].r.toFixed(1)} - r, 8.);
        float hy = ${LAKE_Y.toFixed(1)} + te * toRange;
        if (hy < rangeH(az)) {
          vec3 m = uRange * .75;
          m = mix(m, uWood, smoothstep(${(LAKE_Y + 13).toFixed(1)}, ${(LAKE_Y + 9).toFixed(1)}, hy) * .8);
          m = mix(m, vec3(.86, .9, .95), smoothstep(uSnowLine - 3., uSnowLine + 3., hy) * .8);
          refl = mix(m * uTint, uHazeC, .3);
        }
        if (${LAKE_Y.toFixed(1)} + te * toHills < hillsH(az)) refl = mix(uHills * uTint * .8, uHazeC, .2);
        // the water itself: darker close in, where you look down into it; mirror-like as the angle gets low
        vec3 body = mix(uNear, uFar, smoothstep(95., 200., r)) * uSeason * .8;
        float fres = .03 + .97 * pow(1. - max(-v.y, 0.), 5.);
        vec3 c = mix(body, refl, clamp(fres * 1.25, 0., .9));
        // the far shore's hills cast a darker band under them
        c = mix(c, uShore, smoothstep(175., 196., r) * .35);
        // the sun (or at night the moon) glitters on the water, most where it would reflect
        float gl = pow(max(dot(reflect(v, vec3(0., 1., 0.)), uLit), 0.), 10.);
        vec2 cell = floor(vPos.xz * vec2(.45, 2.));
        float tw = step(.993 - gl * .04, hash12(cell + floor(uTime * 2. + hash12(cell) * 9.)));
        c += uGlint * tw * (.35 * uDay + gl * 2.2) * uGlintK;
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }), []);
  useEffect(() => {
    mat.uniforms.uSeason.value.setRGB(...LAKE_SEASON[season]);
    const range = RIDGE_SEASON[season][0], hills = RIDGE_SEASON[season][1];
    mat.uniforms.uRange.value.set(range.lit ?? RIDGES[0].lit);
    mat.uniforms.uHills.value.set(hills.shade ?? RIDGES[1].shade);
    mat.uniforms.uSnowLine.value = range.snow ?? RIDGES[0].snow ?? 999;
  }, [mat, season]);
  return (
    <mesh position={[0, LAKE_Y, 0]} rotation-x={-Math.PI / 2} material={mat}>
      <circleGeometry args={[210, 96]} />
    </mesh>
  );
}

// ---------------------------------------------------------------- the hillside
const GROUND: Record<Season, string[]> = {
  autumn: ["#6e7d3e", "#7f7c3c", "#5f6c36", "#8c7a3f", "#6c6834", "#74843f"],
  spring: ["#6f8f42", "#78984a", "#668a3d", "#80a04f", "#62843a", "#719748"],
  summer: ["#557d35", "#5d853a", "#4e7531", "#638b3d", "#527a33", "#5a8237"],
  winter: ["#eef2f6", "#e5ebf1", "#f3f6f9", "#dce4ec", "#e9eef3", "#f0f3f7"],
};

function Ground({ season }: { season: Season }) {
  const { geo, pick } = useMemo(() => {
    const g = new THREE.RingGeometry(3.2, 112, 180, 60);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, r = rng(5), pick = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) {
      p.setY(i, groundY(p.getX(i), p.getZ(i)));
      pick[i] = Math.floor(r() * 6);
    }
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    g.computeVertexNormals();
    return { geo: g, pick };
  }, []);
  useEffect(() => {
    const tones = GROUND[season].map((h) => new THREE.Color(h)), c = geo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < pick.length; i++) c.setXYZ(i, tones[pick[i]].r, tones[pick[i]].g, tones[pick[i]].b);
    c.needsUpdate = true;
  }, [geo, pick, season]);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: true }), []);
  return <mesh geometry={geo} material={mat} />;
}

// ---------------------------------------------------------------- the town on the shore
/** the far village's windows after dark: each comes on in the evening and goes off when its household goes to bed (a
 * few after midnight), and some come on again before dawn for the early risers */
const WINDOW_VERT = /* glsl */ `
  uniform float uHours, uRise, uSet, uScale;
  attribute float aBed, aWake, aSize, aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vLit;
  void main(){
    float h = uHours, hh = h < 12. ? h + 24. : h, on = uSet + .1 + aSeed * .7;
    float lit = smoothstep(on, on + .08, hh) * (1. - smoothstep(aBed, aBed + .08, hh));
    vLit = max(lit, smoothstep(aWake, aWake + .08, h) * (1. - smoothstep(uRise + .3, uRise + .5, h)));
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const WINDOW_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vLit;
  void main(){
    vec2 c = gl_PointCoord - .5;
    float a = smoothstep(.5, .18, max(abs(c.x) * 1.35, abs(c.y))) * vLit;
    if (a < .01) discard;
    gl_FragColor = vec4(vColor * 2.4 * a, 1.);
  }`;

/** how high a house's ridge stands over its eaves, for each unit of its walls' height */
const RIDGE_K = 0.62;
const V2 = (x: number, y: number) => new THREE.Vector2(x, y);
/** a house's body, one unit wide, long and tall to the eaves: its walls, and the gable ends up into the roof */
function houseBody() {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([V2(-0.5, 0), V2(0.5, 0), V2(0.5, 1), V2(0, 1 + RIDGE_K), V2(-0.5, 1)]), { depth: 1, bevelEnabled: false });
  return g.translate(0, 0, -0.5);
}
/** its roof: two slopes with some thickness, running out past the walls at the eaves and the gables */
function houseRoof() {
  const o = 0.08, t = 0.07, fall = o * 2 * RIDGE_K;
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([V2(-0.5 - o, 1 - fall), V2(0, 1 + RIDGE_K), V2(0.5 + o, 1 - fall), V2(0.5 + o, 1 - fall + t), V2(0, 1 + RIDGE_K + t * 1.15), V2(-0.5 - o, 1 - fall + t)]), { depth: 1.12, bevelEnabled: false });
  return g.translate(0, 0, -0.56);
}
/** walls with windows: two floors of them along the long sides and on the gable ends, a door low on one side; dark
 * glass by day, and after dark lit one by one in the evening and put out again at each household's bedtime */
function wallMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uHours: U.hours, uRise: U.rise, uSet: U.set });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLoc, vSize, vObjN;\nvarying float vSeed;")
      .replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vLoc = position; vObjN = normal;
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        uniform float uHours, uRise, uSet;
        varying vec3 vLoc, vSize, vObjN;
        varying float vSeed;
        float wh(float n){ return fract(sin(n * 91.345 + vSeed * 47.13) * 43758.5453); }
        float winLit = 0.;`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        bool side = abs(vObjN.x) > .5, gable = abs(vObjN.z) > .5;
        if (side || gable) {
          float span = side ? vSize.z : vSize.x, u = (side ? vLoc.z + .5 : vLoc.x + .5) * span, v = vLoc.y * vSize.y;
          float cols = max(1., floor(span / 2.4)), cw = span / cols;
          float ci = floor(u / cw), cx = u - (ci + .5) * cw;
          float fl = floor(v / 2.6), fy = v - fl * 2.6 - 1.45;
          float wall = vSize.y;
          bool inWall = v < wall - .35 && fl < 2.5;
          // a door at the foot of one long side
          bool door = side && vObjN.x > 0. && fl < .5 && abs(u - span * (.3 + .4 * vSeed)) < .55 && v < 2.1;
          float win = (inWall && abs(cx) < .55 && abs(fy) < .7) ? 1. : 0.;
          if (door) win = 0.;
          // glass, framed; night lights by the hour, each window on its own clock
          float frame = (abs(cx) > .47 || abs(fy) > .62) ? 1. : 0.;
          float id = ci + fl * 13. + (side ? (vObjN.x > 0. ? 0. : 50.) : (vObjN.z > 0. ? 100. : 150.));
          float h = uHours, hh = h < 12. ? h + 24. : h, on = uSet + .1 + wh(id) * .8, bed = 20.6 + wh(id + 7.) * 5.5;
          float lit = smoothstep(on, on + .08, hh) * (1. - smoothstep(bed, bed + .08, hh)) * step(.3, wh(id + 3.));
          lit = max(lit, step(.82, wh(id + 11.)) * smoothstep(4.8, 4.9, h) * (1. - smoothstep(uRise + .3, uRise + .5, h)));
          if (win > .5) {
            diffuseColor.rgb = frame > .5 ? vec3(.92, .9, .86) : mix(vec3(.16, .2, .25), vec3(.35, .42, .5), smoothstep(-.6, .6, fy));
            winLit = (1. - frame) * lit;
          }
          if (door) diffuseColor.rgb = vec3(.32, .22, .16);
        }`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        outgoingLight = mix(outgoingLight, vec3(1., .78, .45) * 3.2, winLit);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "house-walls";
  return m;
}
/** roofs laid in rows of tiles or slates */
function roofMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLoc;\nvarying float vW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLoc = position; vW = length(instanceMatrix[0].xyz);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLoc;\nvarying float vW;")
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        float row = abs(vLoc.x) * vW / .34;
        diffuseColor.rgb *= .84 + .16 * smoothstep(.1, .3, fract(row)) + .06 * (fract(sin(floor(row) * 12.9) * 43758.) - .5);`);
  };
  m.customProgramCacheKey = () => "house-roofs";
  return m;
}

type House = { x: number; z: number; w: number; d: number; h: number; yaw: number; wall: THREE.Color; roof: THREE.Color; chimney: boolean };

function Town({ season }: { season: Season }) {
  const { meshes, roofs, roofMesh, chimneyMesh, chimneyRoofs } = useMemo(() => {
    const r = rng(77);
    const walls = ["#f2efe8", "#ebe3d3", "#efe4c9", "#dfe3e6", "#e9d6b4", "#d9b98f", "#c8d1d6", "#a3432f", "#f4eee2"].map((h) => new THREE.Color(h));
    const roofCols = ["#3f444c", "#53463f", "#363c45", "#5a5f66", "#4a4f57", "#6b4a3c", "#8a4a36", "#7a3f30"].map((h) => new THREE.Color(h));
    const spots: House[] = [];
    for (let k = 0; k < 6000 && spots.length < 170; k++) {
      const a = -0.85 + r() * 1.95, rad = 50 + r() * 50;
      // the old town by the shore, right of centre, and a few streets up the hill on the left
      const dens = Math.exp(-((a - 0.25) ** 2) / 0.09) + 0.55 * Math.exp(-((a + 0.5) ** 2) / 0.04) + 0.1;
      if (r() > dens * 0.8) continue;
      const x = Math.sin(a) * rad, z = -Math.cos(a) * rad;
      if (spots.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 30)) continue;
      // the church's square, by the water
      if ((x - CHURCH.x) ** 2 + (z - CHURCH.z) ** 2 < 140) continue;
      const big = r() < 0.12;
      // ridges mostly along the slope's contour, a few turned to face the lake gable-on
      const yaw = Math.PI / 2 - a + (r() < 0.25 ? Math.PI / 2 : 0) + (r() - 0.5) * 0.3;
      const h0 = big ? 4.6 + r() * 1.6 : 2.9 + r() * 1.4;
      // in front of the window, lower toward the shore, so their ridges stay about level with the lake beyond
      const sight = Math.abs(a) < 0.6 ? Math.max(2.4, ((1.42 - rad * Math.tan(0.125) - groundY(x, z)) * 1.25) / (1 + RIDGE_K)) : 99;
      spots.push({
        x, z, yaw,
        w: big ? 5.4 + r() * 1.6 : 3.6 + r() * 1.4, d: big ? 7 + r() * 3 : 4.2 + r() * 2.2, h: Math.min(h0, sight),
        wall: walls[Math.floor(r() * walls.length)], roof: roofCols[Math.floor(r() * roofCols.length)], chimney: r() < 0.55,
      });
    }
    const body = new THREE.InstancedMesh(houseBody(), wallMaterial(), spots.length);
    const roof = new THREE.InstancedMesh(houseRoof(), roofMaterial(), spots.length);
    const chimneys = spots.filter((s) => s.chimney);
    const chim = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: "#ffffff" }), chimneys.length);
    const o = new THREE.Object3D(), q = new THREE.Object3D();
    spots.forEach((s, i) => {
      o.position.set(s.x, groundY(s.x, s.z) - 0.35, s.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.set(s.w, s.h, s.d);
      o.updateMatrix();
      body.setMatrixAt(i, o.matrix);
      body.setColorAt(i, s.wall);
      roof.setMatrixAt(i, o.matrix);
      roof.setColorAt(i, s.roof);
    });
    chimneys.forEach((s, i) => {
      // up through one slope, toward an end
      q.position.set(s.x, 0, s.z);
      q.rotation.set(0, s.yaw, 0);
      q.updateMatrix();
      const side = (i % 2 ? 1 : -1) * 0.22, along = (i % 3 ? 0.28 : -0.3);
      const local = new THREE.Vector3(side * s.w, groundY(s.x, s.z) - 0.35 + s.h * (1 + RIDGE_K * (1 - Math.abs(side) * 2)) - 0.4, along * s.d);
      const p = local.clone().applyEuler(new THREE.Euler(0, s.yaw, 0)).add(new THREE.Vector3(s.x, 0, s.z));
      o.position.copy(p);
      o.rotation.set(0, s.yaw, 0);
      o.scale.set(0.55, 1.5, 0.7);
      o.updateMatrix();
      chim.setMatrixAt(i, o.matrix);
      chim.setColorAt(i, new THREE.Color("#8e7f72"));
    });
    body.castShadow = roof.castShadow = false;
    return { meshes: [body, roof, chim], roofs: spots.map((s) => s.roof), roofMesh: roof, chimneyMesh: chim, chimneyRoofs: chimneys.length };
  }, []);
  // snow on the roofs in winter
  useEffect(() => {
    const snow = new THREE.Color("#eef2f6"), c = new THREE.Color();
    roofs.forEach((r, i) => roofMesh.setColorAt(i, season === "winter" ? c.copy(r).lerp(snow, 0.85) : r));
    if (roofMesh.instanceColor) roofMesh.instanceColor.needsUpdate = true;
    for (let i = 0; i < chimneyRoofs; i++) chimneyMesh.setColorAt(i, c.set(season === "winter" ? "#b8b3ad" : "#8e7f72"));
    if (chimneyMesh.instanceColor) chimneyMesh.instanceColor.needsUpdate = true;
  }, [roofs, roofMesh, chimneyMesh, chimneyRoofs, season]);
  return (
    <>
      {meshes.map((m, i) => <primitive key={i} object={m} />)}
      <Church season={season} />
      <FarShore season={season} />
    </>
  );
}

/** the church on the shore: a long white nave, a square tower at its end, and a tall slate spire */
const CHURCH = { a: 0.33, r: 93, get x() { return Math.sin(this.a) * this.r; }, get z() { return -Math.cos(this.a) * this.r; } };
function Church({ season }: { season: Season }) {
  const g = useMemo(() => ({ body: houseBody(), roof: houseRoof() }), []);
  const m = useMemo(() => ({
    wall: new THREE.MeshLambertMaterial({ color: "#f4f1ea" }),
    roof: new THREE.MeshLambertMaterial({ color: "#3d434b" }),
    clock: new THREE.MeshBasicMaterial({ color: "#2b2b2b" }),
  }), []);
  useEffect(() => { m.roof.color.set(season === "winter" ? "#e3e8ee" : "#3d434b"); }, [m, season]);
  const y = groundY(CHURCH.x, CHURCH.z) - 0.4, yaw = Math.PI / 2 - CHURCH.a + Math.PI / 2;
  return (
    <group position={[CHURCH.x, y, CHURCH.z]} rotation-y={yaw}>
      <mesh geometry={g.body} scale={[7, 7.5, 16]} material={m.wall} />
      <mesh geometry={g.roof} scale={[7, 7.5, 16]} material={m.roof} />
      {/* the tower, at the lake end, and its spire */}
      <mesh position={[0, 8.5, 9]} material={m.wall}><boxGeometry args={[4.2, 17, 4.2]} /></mesh>
      <mesh position={[0, 17.4, 9]} material={m.roof}><boxGeometry args={[4.6, 0.8, 4.6]} /></mesh>
      <mesh position={[0, 23.6, 9]} rotation-y={Math.PI / 4} material={m.roof}><coneGeometry args={[3.1, 11.5, 4]} /></mesh>
      <mesh position={[0, 14.2, 11.12]} material={m.clock}><circleGeometry args={[0.9, 24]} /></mesh>
    </group>
  );
}

/** the far shore: a strip of land at the foot of the wooded hills across the lake, and a village along it, its
 * windows lit after dark */
function FarShore({ season }: { season: Season }) {
  const { strip, houses, roofsMesh, windows, roofs } = useMemo(() => {
    const r = rng(311);
    const strip = new THREE.Mesh(new THREE.RingGeometry(181, 194, 160, 1, -2.2, 2.8).rotateX(-Math.PI / 2).translate(0, LAKE_Y + 0.35, 0), new THREE.MeshLambertMaterial({ color: "#6d7d55" }));
    const spots: { x: number; z: number; w: number; h: number; d: number; yaw: number }[] = [];
    for (let k = 0; k < 900 && spots.length < 55; k++) {
      const a = -0.75 + r() * 1.6, rad = 184 + r() * 7;
      if (r() > 0.35 + 0.65 * Math.exp(-((a - 0.15) ** 2) / 0.05) + 0.4 * Math.exp(-((a + 0.45) ** 2) / 0.01)) continue;
      const x = Math.sin(a) * rad, z = -Math.cos(a) * rad;
      if (spots.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 9)) continue;
      spots.push({ x, z, w: 1.6 + r() * 1, h: 1.1 + r() * 0.8, d: 2 + r() * 1.3, yaw: Math.PI / 2 - a + (r() - 0.5) * 0.4 });
    }
    const walls = ["#f1ece2", "#e8dcc4", "#dfe4e8", "#efe6d4", "#b5513d"].map((h) => new THREE.Color(h));
    const roofCols = ["#45474d", "#7a4535", "#5b5650"].map((h) => new THREE.Color(h));
    const houses = new THREE.InstancedMesh(houseBody(), new THREE.MeshLambertMaterial({ color: "#ffffff" }), spots.length);
    const roofsMesh = new THREE.InstancedMesh(houseRoof(), new THREE.MeshLambertMaterial({ color: "#ffffff" }), spots.length);
    const roofs: THREE.Color[] = [];
    const o = new THREE.Object3D(), pos: number[] = [], bed: number[] = [], wake: number[] = [], size: number[] = [], seed: number[] = [], color: number[] = [];
    const warm = ["#ffc777", "#ffd796", "#ffb866", "#ffe2b0", "#cfe0ff"].map((h) => new THREE.Color(h));
    spots.forEach((s, i) => {
      o.position.set(s.x, LAKE_Y + 0.3, s.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.set(s.w, s.h, s.d);
      o.updateMatrix();
      houses.setMatrixAt(i, o.matrix);
      roofsMesh.setMatrixAt(i, o.matrix);
      houses.setColorAt(i, walls[Math.floor(r() * walls.length)]);
      roofs.push(roofCols[Math.floor(r() * roofCols.length)]);
      // its windows toward the lake, lit after dark
      const n = 1 + Math.floor(r() * 3), out = new THREE.Vector3(-s.x, 0, -s.z).normalize(), across = new THREE.Vector3(out.z, 0, -out.x);
      for (let k = 0; k < n; k++) {
        const p = new THREE.Vector3(s.x, LAKE_Y + 0.3 + s.h * (0.35 + r() * 0.35), s.z).addScaledVector(out, s.w * 0.55).addScaledVector(across, (r() - 0.5) * s.d * 0.7);
        pos.push(p.x, p.y, p.z);
        bed.push(20.6 + r() * 5.2);
        wake.push(r() < 0.3 ? 4.7 + r() * 1.4 : 99);
        size.push(0.4 + r() * 0.25);
        seed.push(r());
        const c = warm[Math.floor(r() * warm.length)];
        color.push(c.r, c.g, c.b);
      }
    });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    wg.setAttribute("aBed", new THREE.Float32BufferAttribute(bed, 1));
    wg.setAttribute("aWake", new THREE.Float32BufferAttribute(wake, 1));
    wg.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1));
    wg.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    wg.setAttribute("aColor", new THREE.Float32BufferAttribute(color, 3));
    const windows = new THREE.Points(wg, new THREE.ShaderMaterial({
      uniforms: { uHours: U.hours, uRise: U.rise, uSet: U.set, uScale: POINT_SCALE },
      vertexShader: WINDOW_VERT, fragmentShader: WINDOW_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    windows.frustumCulled = false;
    return { strip, houses, roofsMesh, windows, roofs };
  }, []);
  useEffect(() => {
    const snow = new THREE.Color("#eef2f6"), c = new THREE.Color();
    roofs.forEach((r, i) => roofsMesh.setColorAt(i, season === "winter" ? c.copy(r).lerp(snow, 0.85) : r));
    if (roofsMesh.instanceColor) roofsMesh.instanceColor.needsUpdate = true;
    (strip.material as THREE.MeshLambertMaterial).color.set(season === "winter" ? "#e9eef3" : season === "autumn" ? "#7d7a4c" : "#6d7d55");
  }, [roofs, roofsMesh, strip, season]);
  return (
    <>
      <primitive object={strip} />
      <primitive object={houses} />
      <primitive object={roofsMesh} />
      <primitive object={windows} />
    </>
  );
}

// ---------------------------------------------------------------- the air outside: snow, falling leaves, blossom, fireflies
/** reach: how far out from the house they are; dim: how much darker they look at night */
type Air = { n: number; colors: string[]; size: number; fall: number; sway: number; tumble: number; glow: number; top: number; span: number; reach: number; dim: number };
const AIR: Record<Season, Air> = {
  winter: { n: 700, colors: ["#ffffff", "#f2f6ff", "#e8efff"], size: 0.09, fall: 0.55, sway: 0.35, tumble: 0, glow: 0, top: 8, span: 15, reach: 20, dim: 0.55 },
  autumn: { n: 46, colors: ["#d9822b", "#e6a640", "#c0602a", "#b9552c", "#e8c35a"], size: 0.24, fall: 0.7, sway: 1.1, tumble: 1, glow: 0, top: 6, span: 11, reach: 9, dim: 0.85 },
  spring: { n: 90, colors: ["#f7c6d4", "#f2b3c6", "#fbe3ea", "#ffffff"], size: 0.12, fall: 0.42, sway: 0.9, tumble: 1, glow: 0, top: 6, span: 11, reach: 9, dim: 0.85 },
  // summer nights: fireflies over the hillside below the house
  summer: { n: 70, colors: ["#d8ff7a", "#f1ff9a", "#c6f26b"], size: 0.09, fall: 0, sway: 0.9, tumble: 0, glow: 1, top: 0.5, span: 5, reach: 20, dim: 0 },
};
const AIR_VERT = /* glsl */ `
  uniform float uTime, uFall, uSway, uSize, uScale, uTop, uSpan, uGlow, uLight, uNight;
  attribute float aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vSpin, vA;
  void main(){
    vec3 p = position;
    float t = uTime + aSeed * 50.;
    p.y = uTop - mod(uTop - p.y + uTime * uFall * (.7 + aSeed * .6), uSpan);
    p.x += sin(t * .63 + aSeed * 11.) * uSway;
    p.z += cos(t * .51 + aSeed * 7.) * uSway * .8;
    p.y += sin(t * .41 + aSeed * 5.) * .5 * uGlow;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_PointSize = uSize * (.7 + aSeed * .6) * uScale / -mv.z;
    vSpin = t * (1.2 + aSeed * 1.8);
    // falling things fade in and out at the top and the bottom of the fall; fireflies blink, and only at night
    float edge = smoothstep(0., 1.5, uTop - p.y) * smoothstep(0., 1.5, p.y - (uTop - uSpan));
    vA = mix(edge, smoothstep(.55, 1., sin(t * 1.7 + aSeed * 31.)) * uNight, uGlow);
    vColor = aColor * mix(uLight, 2.6, uGlow);
    gl_Position = projectionMatrix * mv;
  }`;
const AIR_FRAG = /* glsl */ `
  uniform float uTumble, uGlow;
  varying vec3 vColor;
  varying float vSpin, vA;
  void main(){
    vec2 c = gl_PointCoord - .5;
    float s = sin(vSpin), co = cos(vSpin);
    c = mat2(co, -s, s, co) * c;
    // a leaf or a petal tumbles as it falls: edge-on one moment, flat the next
    c.y *= mix(1., 2.2 + 1.4 * abs(sin(vSpin * .7)), uTumble);
    float a = (1. - smoothstep(mix(.5, .7, uTumble), 1., length(c) * 2.)) * vA;
    if (a < .02) discard;
    gl_FragColor = uGlow > .5 ? vec4(vColor * a, 1.) : vec4(vColor, a);
  }`;

function Weather({ season }: { season: Season }) {
  const air = AIR[season];
  const points = useMemo(() => {
    const r = rng(91), pos: number[] = [], seed: number[] = [], color: number[] = [];
    const cols = air.colors.map((h) => new THREE.Color(h));
    while (seed.length < air.n) {
      const x = (r() - 0.5) * (air.reach * 1.5), z = 2.5 - r() * (air.reach + 2.5);
      // never inside the room, nor up against its glass
      if (Math.abs(x) < 4.3 && z > -3.6) continue;
      pos.push(x, air.top - r() * air.span, z);
      seed.push(r());
      const c = cols[Math.floor(r() * cols.length)];
      color.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    g.setAttribute("aColor", new THREE.Float32BufferAttribute(color, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: TIME, uScale: POINT_SCALE, uNight: U.night, uLight: { value: 1 },
        uFall: { value: air.fall }, uSway: { value: air.sway }, uSize: { value: air.size }, uTop: { value: air.top }, uSpan: { value: air.span },
        uTumble: { value: air.tumble }, uGlow: { value: air.glow },
      },
      vertexShader: AIR_VERT, fragmentShader: AIR_FRAG,
      transparent: true, depthWrite: false, blending: air.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const p = new THREE.Points(g, mat);
    p.frustumCulled = false;
    return p;
  }, [air]);
  useEffect(() => () => { points.geometry.dispose(); (points.material as THREE.Material).dispose(); }, [points]);
  // what falls is lit by the hour: bright by day, dim under the moon
  useFrame(() => { (points.material as THREE.ShaderMaterial).uniforms.uLight.value = 1 - air.dim * SKY.night; });
  return <primitive object={points} />;
}

export default function Outside() {
  const season = useSeason();
  useEffect(() => { U.snow.value = season === "winter" ? 1 : 0; }, [season]);
  useFrame(({ clock, camera, gl }) => {
    TIME.value = clock.elapsedTime;
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
    POINT_SCALE.value = gl.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
  });
  return (
    <group>
      <Sky />
      {RIDGES.map((d) => <Ridge key={d.seed} d={d} season={season} />)}
      <Lake season={season} />
      <Ground season={season} />
      <Town season={season} />
      <Trees season={season} />
      <Weather season={season} />
      <Life season={season} />
      <OccasionsOutside />
    </group>
  );
}
