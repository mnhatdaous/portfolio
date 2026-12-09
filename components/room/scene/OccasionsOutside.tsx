"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { useOccasions } from "../lib/occasions";
import { SKY } from "../lib/sky";
import { canvasTexture, rng } from "../lib/textures";
import { foliage, needleTexture, spruceBranches, spruceCore } from "./Trees";
import { POINT_SCALE, TIME, groundY } from "./view";

// What the view puts out for the year's occasions (lib/occasions keeps the dates): kites over the hillside in March,
// a rainbow in April when the sun is low enough to throw one, sailing boats on the lake from May to September, hot-air
// balloons drifting over the far hills in July, a lit Christmas tree by the church in December, fireworks over the
// lake on the nights round Tết, and lanterns floating on the water for the Mid-Autumn Festival.

const LAKE_Y = -14;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const daylight = () => 1 - THREE.MathUtils.smoothstep(SKY.night, 0.2, 0.55);
const dark = () => THREE.MathUtils.smoothstep(SKY.night, 0.35, 0.8);

export default function OccasionsOutside() {
  const on = useOccasions();
  return (
    <>
      {on.has("kites") && <Kites />}
      {on.has("rainbow") && <Rainbow />}
      {on.has("boats") && <Boats />}
      {on.has("balloons") && <Balloons />}
      {on.has("christmas") && <TownTree />}
      {on.has("tet") && <Fireworks />}
      {on.has("midautumn") && <LakeLanterns />}
    </>
  );
}

// ---------------------------------------------------------------- kites
const KITES: { anchor: [number, number]; at: [number, number, number]; colors: [string, string]; size: number }[] = [
  { anchor: [-0.45, 34], at: [-22, 24, -62], colors: ["#d7263d", "#f4d35e"], size: 1.4 },
  { anchor: [0.2, 40], at: [9, 30, -78], colors: ["#1b6ca8", "#f6f6f0"], size: 1.6 },
  { anchor: [0.55, 30], at: [34, 20, -52], colors: ["#2a9d8f", "#e76f51"], size: 1.2 },
];
function kiteTexture(a: string, b: string) {
  return canvasTexture(128, 160, (c, w, h) => {
    c.fillStyle = a;
    c.fillRect(0, 0, w, h);
    c.fillStyle = b;
    c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w, h * 0.42); c.lineTo(w / 2, h * 0.42); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(w / 2, h * 0.42); c.lineTo(0, h * 0.42); c.lineTo(w / 2, h); c.closePath(); c.fill();
    c.strokeStyle = "rgba(40,30,20,0.7)";
    c.lineWidth = 3;
    c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.moveTo(0, h * 0.42); c.lineTo(w, h * 0.42); c.stroke();
  }).texture;
}
function Kites() {
  const parts = useMemo(() => KITES.map((k) => {
    // a diamond, its long axis up; the picture spans it
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, 0, 0.62, 0.16, 0, 0, -1, 0, -0.62, 0.16, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0.5, 1, 1, 0.58, 0.5, 0, 0, 0.58], 2));
    g.setIndex([0, 3, 1, 1, 3, 2]);
    g.computeVertexNormals();
    const kite = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: kiteTexture(...k.colors), side: THREE.DoubleSide }));
    // the line down to whoever's flying it on the hillside, and the tail: bows along a ribbon, rippling
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 24 }, () => V())), new THREE.LineBasicMaterial({ color: "#f2f2f2", transparent: true, opacity: 0.55 }));
    const tail = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.18), new THREE.MeshLambertMaterial({ color: k.colors[0], side: THREE.DoubleSide }), 10);
    line.frustumCulled = tail.frustumCulled = false;
    const ax = Math.sin(k.anchor[0]) * k.anchor[1], az = -Math.cos(k.anchor[0]) * k.anchor[1];
    return { k, kite, line, tail, anchor: V(ax, groundY(ax, az) + 1.4, az) };
  }), []);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), p: V(), q: V() }), []);
  useFrame(() => {
    const t = TIME.value, show = daylight();
    parts.forEach(({ k, kite, line, tail, anchor }, i) => {
      // it rides the wind: drifting, dipping, swinging side to side, tilting into it
      const p = tmp.p.set(k.at[0] + Math.sin(t * 0.31 + i) * 2.5, k.at[1] + Math.sin(t * 0.47 + i * 2) * 1.6, k.at[2] + Math.sin(t * 0.23 + i) * 1.5);
      kite.position.copy(p);
      kite.lookAt(anchor.x, p.y + 8, anchor.z);
      kite.rotateZ(Math.sin(t * 0.9 + i * 1.3) * 0.35);
      kite.scale.setScalar(k.size * show);
      kite.visible = line.visible = tail.visible = show > 0.02;
      // the line sags as it comes down
      const pos = line.geometry.attributes.position as THREE.BufferAttribute;
      for (let j = 0; j < 24; j++) {
        const u = j / 23, x = THREE.MathUtils.lerp(p.x, anchor.x, u), z = THREE.MathUtils.lerp(p.z, anchor.z, u);
        pos.setXYZ(j, x, THREE.MathUtils.lerp(p.y, anchor.y, u) - Math.sin(Math.PI * u) * 3.2, z);
      }
      pos.needsUpdate = true;
      // the tail hangs from the kite's foot and streams out behind it, rippling
      const foot = tmp.q.set(0, -k.size, 0).applyQuaternion(kite.quaternion).add(p);
      for (let j = 0; j < 10; j++) {
        const s = (j + 1) * 0.55;
        tmp.o.position.set(foot.x + Math.sin(t * 3 - j * 0.6 + i) * 0.25 * (j / 10), foot.y - s * 0.8, foot.z + s * 0.45);
        tmp.o.rotation.set(0, Math.sin(t * 2.4 - j * 0.5) * 0.8, Math.sin(t * 3 - j * 0.7) * 0.6);
        tmp.o.scale.setScalar(show);
        tmp.o.updateMatrix();
        tail.setMatrixAt(j, tmp.o.matrix);
      }
      tail.instanceMatrix.needsUpdate = true;
    });
  });
  return <>{parts.map(({ kite, line, tail }, i) => <group key={i}><primitive object={kite} /><primitive object={line} /><primitive object={tail} /></group>)}</>;
}

// ---------------------------------------------------------------- the rainbow
/** a rainbow: 42° round a point a little below the horizon, red outside and violet in, the sky a little brighter
 * inside it and a faint second bow beyond, reversed. A real one stands opposite the sun, which here would put it
 * behind the house; so it's hung out over the mountains, on the side away from the sun, brightest after midday. */
function Rainbow() {
  const { mesh, mat } = useMemo(() => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAxis: { value: V(0, -0.3, -1) }, uK: { value: 0 } },
      vertexShader: "varying vec3 vPos; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: /* glsl */ `
        uniform vec3 uAxis; uniform float uK;
        varying vec3 vPos;
        vec3 spectrum(float x){ return clamp(vec3(abs(x * 6. - 3.) - 1., 2. - abs(x * 6. - 2.), 2. - abs(x * 6. - 4.)), 0., 1.); }
        void main(){
          vec3 d = normalize(vPos - cameraPosition);
          float a = degrees(acos(clamp(dot(d, uAxis), -1., 1.)));
          // primary bow: red at 42.3°, violet at 40.6°; secondary: red at 50.4°, violet at 53.4°
          float p = (a - 40.6) / 1.7, s = (53.4 - a) / 3.;
          vec3 c = vec3(0.);
          c += spectrum(1. - clamp(p, 0., 1.)) * smoothstep(-.15, .1, p) * smoothstep(1.15, .9, p) * .42;
          c += spectrum(1. - clamp(s, 0., 1.)) * smoothstep(-.1, .15, s) * smoothstep(1.1, .85, s) * .12;
          // inside the bow the sky is lighter
          c += vec3(.08) * smoothstep(40.6, 38., a) * smoothstep(20., 36., a);
          // fading where it meets the lake and at its ends
          c *= smoothstep(${(LAKE_Y + 2).toFixed(1)}, ${(LAKE_Y + 16).toFixed(1)}, vPos.y) * uK;
          gl_FragColor = vec4(c, 1.);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    // a big screen far out across the lake, in front of the mountains, that the bow is painted on
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(180, 180, 260, 96, 1, true, Math.PI - 1.9, 3.8), mat);
    mesh.position.y = 40;
    mesh.frustumCulled = false;
    return { mesh, mat };
  }, []);
  useFrame(() => {
    const sun = SKY.sun, side = sun.x > 0 ? -1 : 1, h = SKY.hours;
    // across the lake on the side away from the sun, its middle a little under the horizon
    mat.uniforms.uAxis.value.set(side * 0.5, -0.2, -0.84).normalize();
    mat.uniforms.uK.value = daylight() * THREE.MathUtils.smoothstep(sun.y, 0.03, 0.12) * (0.45 + 0.5 * THREE.MathUtils.smoothstep(h, 12.5, 15.5)) * 0.9;
  });
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------- sailing boats
function boatGeometry() {
  // a hull six metres long, its deck a little up from the water; a mast; a mainsail and a jib, white
  const hull = new THREE.Shape([new THREE.Vector2(0, 3.1), new THREE.Vector2(0.9, 1.2), new THREE.Vector2(0.95, -1.6), new THREE.Vector2(0.6, -2.8), new THREE.Vector2(-0.6, -2.8), new THREE.Vector2(-0.95, -1.6), new THREE.Vector2(-0.9, 1.2)]);
  const h = new THREE.ExtrudeGeometry(hull, { depth: 0.6, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.5, 0);
  return h;
}
function Boats() {
  const boats = useMemo(() => {
    const r = rng(31), hullG = boatGeometry();
    const mats = { hull: new THREE.MeshLambertMaterial({ color: "#f4f2ec" }), deck: new THREE.MeshLambertMaterial({ color: "#a47b55" }), sail: new THREE.MeshLambertMaterial({ color: "#fbfaf6", side: THREE.DoubleSide }), mast: new THREE.MeshLambertMaterial({ color: "#d9d9d9" }) };
    const main = new THREE.BufferGeometry().setFromPoints([V(0, 1.1, -0.15), V(0, 8.2, -0.25), V(0, 1.1, -2.6)]);
    main.setIndex([0, 1, 2]);
    main.computeVertexNormals();
    const jib = new THREE.BufferGeometry().setFromPoints([V(0, 1.0, 2.7), V(0, 7.2, 0), V(0, 1.1, 0.25)]);
    jib.setIndex([0, 1, 2]);
    jib.computeVertexNormals();
    return Array.from({ length: 4 }, (_, i) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(hullG, mats.hull));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 7.6, 6).translate(0, 4.6, 0), mats.mast));
      const sails = new THREE.Group();
      sails.add(new THREE.Mesh(main, mats.sail), new THREE.Mesh(jib, mats.sail));
      g.add(sails);
      return { g, sails, c: V(-60 + i * 42 + r() * 10, LAKE_Y, -150 - r() * 22), R: 18 + r() * 14, w: (0.012 + r() * 0.01) * (r() < 0.5 ? -1 : 1), ph: r() * 6.3 };
    });
  }, []);
  const tmp = useMemo(() => V(), []);
  useFrame(() => {
    const t = TIME.value;
    boats.forEach(({ g, sails, c, R, w, ph }, i) => {
      const a = t * w + ph;
      g.position.set(c.x + Math.cos(a) * R, c.y + 0.05 + Math.sin(t * 1.1 + i) * 0.06, c.z + Math.sin(a) * R * 0.35);
      tmp.set(c.x + Math.cos(a + Math.sign(w) * 0.05) * R, g.position.y, c.z + Math.sin(a + Math.sign(w) * 0.05) * R * 0.35);
      g.lookAt(tmp);
      // heeling to the wind, the sails swung out to it
      g.rotateZ(0.16 * Math.sign(w) + Math.sin(t * 0.7 + i) * 0.03);
      sails.rotation.y = -0.35 * Math.sign(w);
    });
  });
  return <>{boats.map(({ g }, i) => <primitive key={i} object={g} />)}</>;
}

// ---------------------------------------------------------------- hot-air balloons
function envelopeTexture(cols: string[]) {
  return canvasTexture(256, 128, (c, w, h) => {
    cols.forEach((col, i) => { c.fillStyle = col; c.fillRect((i / cols.length) * w, 0, w / cols.length + 1, h); });
    c.fillStyle = "rgba(255,255,255,0.12)";
    c.fillRect(0, h * 0.2, w, h * 0.05);
  }).texture;
}
function Balloons() {
  const balloons = useMemo(() => {
    // the envelope: a teardrop, turned; the basket under it, and the burner's glow
    // the envelope: round on top, narrowing straight down to its mouth over the burner
    const prof: THREE.Vector2[] = [new THREE.Vector2(1.9, 1.2)];
    for (let i = 0; i <= 20; i++) {
      const th = (1 - i / 20) * THREE.MathUtils.degToRad(112);
      prof.push(new THREE.Vector2(Math.max(0.01, 7.5 * Math.sin(th)), 11 + 7.5 * Math.cos(th)));
    }
    const env = new THREE.LatheGeometry(prof, 36);
    const schemes = [["#d62828", "#f77f00", "#fcbf49", "#eae2b7"], ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"], ["#5f0f40", "#9a031e", "#fb8b24", "#e36414"], ["#003049", "#f1faee", "#a8dadc", "#457b9d"]];
    return schemes.map((cols, i) => {
      const tex = envelopeTexture(cols);
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(3, 1);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(env, new THREE.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.28 })));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3).translate(0, -1.4, 0), new THREE.MeshLambertMaterial({ color: "#7a5a3a" })));
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6).translate(0, 0.6, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb347").multiplyScalar(3), toneMapped: false }));
      g.add(flame);
      return { g, flame, at: V(-75 + i * 50, 40 + (i % 2) * 16, -178 - (i % 3) * 8), ph: i * 1.7 };
    });
  }, []);
  useFrame(() => {
    const t = TIME.value, show = daylight();
    balloons.forEach(({ g, flame, at, ph }) => {
      // drifting on the breeze, rising and sinking a little; the burner flares now and then
      g.position.set(at.x + ((t * 0.6 + ph * 40) % 120) - 60, at.y + Math.sin(t * 0.08 + ph) * 4, at.z + Math.sin(t * 0.05 + ph) * 6);
      g.rotation.y = t * 0.02 + ph;
      g.scale.setScalar(Math.max(0.001, show));
      flame.visible = Math.sin(t * 0.7 + ph * 3) > 0.75;
      g.visible = show > 0.02;
    });
  });
  return <>{balloons.map(({ g }, i) => <primitive key={i} object={g} />)}</>;
}

// ---------------------------------------------------------------- Christmas: the town's tree by the church
function TownTree() {
  const { tree, lights } = useMemo(() => {
    const a = 0.285, r = 96, x = Math.sin(a) * r, z = -Math.cos(a) * r, y = groundY(x, z) - 0.4, H = 14;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const m = new THREE.Matrix4().compose(V(), new THREE.Quaternion(), V(H * 1.3, H, H * 1.3));
    for (const [geo, mat] of [[spruceCore(18), foliage(0.003, 3)], [spruceBranches(28), foliage(0.003, 3, needleTexture(11))]] as const) {
      const im = new THREE.InstancedMesh(geo, mat, 1);
      im.setMatrixAt(0, m);
      im.setColorAt(0, new THREE.Color("#3d6a48"));
      g.add(im);
    }
    // lights wound round it in warm white and colours, and a star
    const rr = rng(25), pos: number[] = [], col: number[] = [], seed: number[] = [];
    const cols = ["#ffd49a", "#ffd49a", "#ff5a5a", "#ffd23f", "#5ad1ff", "#9bff7a"].map((h) => new THREE.Color(h));
    for (let i = 0; i < 260; i++) {
      const u = i / 260, t = 1 - Math.sqrt(1 - u), yy = (0.14 + 0.76 * t) * H, ang = t * Math.PI * 2 * 9 + rr() * 0.4;
      const rad = (0.15 * Math.pow(1 - t, 1.05) + 0.02) * H * 1.3 * (0.85 + rr() * 0.1);
      pos.push(x + Math.cos(ang) * rad, y + yy, z + Math.sin(ang) * rad);
      const c = cols[Math.floor(rr() * cols.length)];
      col.push(c.r, c.g, c.b);
      seed.push(rr());
    }
    pos.push(x, y + H * 1.04, z);
    col.push(1, 0.85, 0.45);
    seed.push(-1);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute("aColor", new THREE.Float32BufferAttribute(col, 3));
    lg.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const lights = new THREE.Points(lg, new THREE.ShaderMaterial({
      uniforms: { uTime: TIME, uScale: POINT_SCALE, uDark: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime, uScale, uDark;
        attribute vec3 aColor; attribute float aSeed;
        varying vec3 vC; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          float star = step(aSeed, -.5);
          gl_PointSize = mix(.55, 2.2, star) * uScale / -mv.z;
          vA = (.55 + .45 * sin(uTime * (1.5 + aSeed * 3.) + aSeed * 40.)) * mix(.25, 1., uDark);
          vC = aColor;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .1, d) * vA; if (a < .01) discard; gl_FragColor = vec4(vC * a * 2.5, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    lights.frustumCulled = false;
    return { tree: g, lights };
  }, []);
  useFrame(() => { (lights.material as THREE.ShaderMaterial).uniforms.uDark.value = dark(); });
  return <><primitive object={tree} /><primitive object={lights} /></>;
}

// ---------------------------------------------------------------- Tết: fireworks over the lake
const BURSTS = 6, SPARKS = 140;
function Fireworks() {
  const { points, geo, state } = useMemo(() => {
    const n = BURSTS * SPARKS, geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("aVel", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const born = new Float32Array(n).fill(-100);
    geo.setAttribute("aBorn", new THREE.BufferAttribute(born, 1));
    const points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: TIME, uScale: POINT_SCALE },
      vertexShader: /* glsl */ `
        uniform float uTime, uScale;
        attribute vec3 aVel, aColor; attribute float aBorn;
        varying vec3 vC; varying float vA;
        void main(){
          float t = uTime - aBorn;
          // flung out, slowed by the air, falling, fading
          vec3 p = position + aVel * (1. - exp(-t * 1.6)) / 1.6 + vec3(0., -2.2 * t * t, 0.);
          vA = t < 0. || t > 2.6 ? 0. : (1. - smoothstep(1.2, 2.6, t)) * (.7 + .3 * sin(t * 40. + aVel.x));
          vC = aColor;
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = .55 * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main(){ float a = smoothstep(.5, .05, length(gl_PointCoord - .5)) * vA; if (a < .01) discard; gl_FragColor = vec4(vC * a * 3., 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    points.frustumCulled = false;
    return { points, geo, state: { next: 0, slot: 0 } };
  }, []);
  useFrame(() => {
    const t = TIME.value;
    // after dark, every few seconds, one goes up over the water and bursts
    if (dark() < 0.5 || t < state.next) return;
    state.next = t + 1.6 + Math.random() * 3.2;
    const k = state.slot, o = V(-55 + Math.random() * 110, 28 + Math.random() * 22, -140 - Math.random() * 40);
    const palette = [["#ff4d4d", "#ffd23f"], ["#ffd23f", "#fff3c4"], ["#5ad1ff", "#ffffff"], ["#9bff7a", "#ffd23f"], ["#ff7ad9", "#ffffff"]][Math.floor(Math.random() * 5)].map((h) => new THREE.Color(h));
    const pos = geo.attributes.position as THREE.BufferAttribute, vel = geo.attributes.aVel as THREE.BufferAttribute, col = geo.attributes.aColor as THREE.BufferAttribute, born = geo.attributes.aBorn as THREE.BufferAttribute;
    const d = V();
    for (let i = 0; i < SPARKS; i++) {
      const j = k * SPARKS + i;
      d.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(9 + Math.random() * 3);
      pos.setXYZ(j, o.x, o.y, o.z);
      vel.setXYZ(j, d.x, d.y, d.z);
      const c = palette[i % 2];
      col.setXYZ(j, c.r, c.g, c.b);
      born.setX(j, t);
    }
    for (const a of [pos, vel, col, born]) a.needsUpdate = true;
    state.slot = (k + 1) % BURSTS;
  });
  return <primitive object={points} />;
}

// ---------------------------------------------------------------- Mid-Autumn: lanterns on the lake
function LakeLanterns() {
  const points = useMemo(() => {
    const r = rng(15), pos: number[] = [], seed: number[] = [];
    for (let i = 0; i < 110; i++) {
      const a = (r() - 0.5) * 1.1, rad = 112 + r() * 45;
      pos.push(Math.sin(a) * rad, LAKE_Y + 0.25, -Math.cos(a) * rad);
      seed.push(r());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: TIME, uScale: POINT_SCALE, uDark: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime, uScale, uDark;
        attribute float aSeed;
        varying float vA, vS;
        void main(){
          vec3 p = position + vec3(sin(uTime * .05 + aSeed * 30.) * 3., sin(uTime * 1.3 + aSeed * 9.) * .05, uTime * .15 * (aSeed - .5));
          vA = uDark * (.75 + .25 * sin(uTime * (3. + aSeed * 4.) + aSeed * 20.));
          vS = aSeed;
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = 1.5 * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA, vS;
        void main(){
          vec2 c = gl_PointCoord - .5;
          float a = smoothstep(.5, .12, length(c * vec2(1., .8))) * vA;
          if (a < .01) discard;
          gl_FragColor = vec4(mix(vec3(1., .55, .2), vec3(1., .78, .4), vS) * a * 2.4, 1.);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    p.frustumCulled = false;
    return p;
  }, []);
  useFrame(() => { (points.material as THREE.ShaderMaterial).uniforms.uDark.value = dark(); });
  return <primitive object={points} />;
}
