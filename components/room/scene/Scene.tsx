"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, HueSaturation, Noise, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import CameraRig from "../camera/CameraRig";
import { SKY, updateSky } from "../lib/sky";
import { useRoom } from "../store";
import Bookshelf from "./Bookshelf";
import Cat from "./Cat";
import Computer from "./Computer";
import CorkBoard from "./CorkBoard";
import Desk from "./Desk";
import Outside from "./Outside";
import Phone from "./Phone";
import { FiddleLeafFig, IvyShelf, Monstera, OliveTree, RecordMonstera, RubberPlant } from "./Plants";
import Occasions from "./Occasions";
import { Calendar } from "./Calendar";
import { DustMotes, Mug, PendantLamp, ReadingCorner } from "./Props";
import { DeskLamp } from "./DeskLamp";
import { Headphones } from "./Headphones";
import { Paintings } from "./Art";
import { RecordPlayer } from "./RecordPlayer";
import Room, { GLASS_Z, ROOF, ROOF_Z, ROOM } from "./Room";

/** the room is "ready" once it has drawn a few frames and everything in it has been drawn once, behind the scenes, so
 * that turning to look at something for the first time doesn't stall while its shader compiles, its picture goes up
 * to the graphics card or the renderer asks the card about it (the canvas fades in, the gate offers ENTER) */
function Ready() {
  const n = useRef(0);
  useFrame(({ gl, scene, camera }) => {
    if (n.current++ !== 4) return;
    // into a tiny buffer like the effects' (linear, not yet tone mapped), as the room is drawn
    const into = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const drawAll = () => {
      const was = gl.getRenderTarget(), culled: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (!o.frustumCulled) return;
        o.frustumCulled = false;
        culled.push(o);
      });
      gl.setRenderTarget(into);
      gl.render(scene, camera);
      gl.setRenderTarget(was);
      culled.forEach((o) => (o.frustumCulled = true));
      into.dispose();
      useRoom.getState().setReady();
    };
    const was = gl.getRenderTarget();
    gl.setRenderTarget(into);
    const compiled = gl.compileAsync(scene, camera);
    gl.setRenderTarget(was);
    compiled.then(drawAll, drawAll);
  });
  return null;
}

/** the resolution follows the frame rate: while frames come slowly (fewer than about 45 a second) the room is drawn
 * at a lower resolution, a step at a time. If a step down doesn't speed the frames up, something else is holding them
 * back (a battery saver's frame cap, say): the step is undone and the resolution left alone. */
const DPR_MIN = 0.65, DPR_STEP = 0.25;
function AdaptiveResolution() {
  const setDpr = useThree((s) => s.setDpr);
  const st = useRef({ avg: 16, wait: 4, dpr: 0, before: 0, done: false });
  useFrame(({ viewport }, delta) => {
    const s = st.current;
    if (s.done) return;
    if (!s.dpr) s.dpr = viewport.dpr;
    // a long gap is the tab coming back from the background, not a slow frame
    if (delta > 0.25) {
      s.wait = Math.max(s.wait, 1);
      return;
    }
    s.avg += (Math.min(delta * 1000, 50) - s.avg) * 0.05;
    if ((s.wait -= delta) > 0) return;
    if (s.before) {
      if (s.avg > s.before * 0.9) {
        setDpr((s.dpr += DPR_STEP));
        s.done = true;
        return;
      }
      s.before = 0;
    }
    if (s.avg > 22 && s.dpr > DPR_MIN + 0.01) {
      s.before = s.avg;
      setDpr((s.dpr = Math.max(DPR_MIN, s.dpr - DPR_STEP)));
      s.wait = 2;
    }
  });
  return null;
}

// the windows as soft lights, each shining into the room from its glass: the big window, and the glass roof sloping
// up over it (shining down and in). The side windows' light comes in with the sky's: a soft light like these costs
// every pixel of the room each frame, and two more cost a fifth of the frame.
const SLOPE = new THREE.Vector3(0, (ROOF.eave + ROOM.h) / 2 - 0.06, (GLASS_Z + ROOF_Z) / 2 + 0.05);
const WINDOW_LIGHTS: { pos: [number, number, number]; look: THREE.Vector3; w: number; h: number; k: number }[] = [
  { pos: [0, (0.8 + ROOF.eave) / 2, -2.26], look: new THREE.Vector3(0, 1.2, 0), w: 6.2, h: ROOF.eave - 0.8, k: 1.35 },
  { pos: SLOPE.toArray(), look: SLOPE.clone().add(new THREE.Vector3(0, -Math.cos(ROOF.pitch), Math.sin(ROOF.pitch))), w: 6.2, h: 1.7, k: 1.25 },
];
/** the sky's light, a little stronger for the side windows' */
const SKY_K = 1.25;

/** the light of the hour (lib/sky.ts): the sun or the moon through the glass, the sky's light from all of it, and at
 * night the lamps. They come on at sunset and go off in the morning; in between, they're the visitor's to switch. */
function Daylight() {
  useMemo(() => RectAreaLightUniformsLib.init(), []);
  const rects = useRef<(THREE.RectAreaLight | null)[]>([]);
  useLayoutEffect(() => rects.current.forEach((l, i) => l?.lookAt(WINDOW_LIGHTS[i].look)), []);
  const sun = useRef<THREE.DirectionalLight>(null), sky = useRef<THREE.HemisphereLight>(null), bounce = useRef<THREE.PointLight>(null);
  const dark = useRef<boolean | null>(null);
  useFrame(({ scene }) => {
    updateSky();
    if (sun.current) {
      sun.current.position.copy(SKY.light).multiplyScalar(30);
      sun.current.color.copy(SKY.lightColor);
      sun.current.intensity = SKY.lightK;
    }
    if (sky.current) {
      sky.current.color.copy(SKY.hemiSky);
      sky.current.groundColor.copy(SKY.hemiGround);
      sky.current.intensity = SKY.hemiK * SKY_K;
    }
    rects.current.forEach((l, i) => {
      if (!l) return;
      l.color.copy(SKY.win);
      l.intensity = WINDOW_LIGHTS[i].k * SKY.winK;
    });
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(SKY.haze);
    if (scene.background instanceof THREE.Color) scene.background.copy(SKY.horizon);
    // the lamps: on as the sun goes down, off once it's well up
    const isDark = SKY.sunSin < (dark.current ? 0.06 : 0);
    if (isDark !== dark.current) {
      dark.current = isDark;
      useRoom.setState({ lamp: isDark, deskLamp: isDark, floorLamp: isDark });
    }
    // at night the lamps' light carries round the room, off the walls and the ceiling
    const st = useRoom.getState();
    if (bounce.current) bounce.current.intensity = SKY.night * ((st.lamp ? 1.5 : 0) + (st.deskLamp ? 0.35 : 0) + (st.floorLamp ? 0.8 : 0));
  });
  return (
    <>
      <hemisphereLight ref={sky} args={["#dbe8f5", "#a37b52", 0.75]} />
      <directionalLight
        ref={sun}
        color="#ffe3bf"
        intensity={5.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-6.5}
        shadow-camera-near={5}
        shadow-camera-far={60}
        shadow-bias={-0.0003}
        shadow-normalBias={0.006}
        shadow-radius={2}
      />
      {WINDOW_LIGHTS.map((w, i) => (
        <rectAreaLight key={i} ref={(l) => { rects.current[i] = l; }} position={w.pos} width={w.w} height={w.h} intensity={w.k} color="#eaf2fb" />
      ))}
      <pointLight ref={bounce} position={[0.2, 2.75, 0.4]} color="#ffcf9a" intensity={0} distance={11} decay={1.3} />
    </>
  );
}

export default function Scene() {
  return (
    <>
      <color attach="background" args={["#dce7ef"]} />
      <fog attach="fog" args={["#dbe5ec", 60, 380]} />
      <Daylight />

      <Room />
      <Desk />
      <Computer />
      <Phone />
      <Cat />
      <Mug />
      <PendantLamp />
      <DeskLamp />
      <Headphones />
      <Monstera />
      <RubberPlant />
      <OliveTree />
      <FiddleLeafFig />
      <CorkBoard />
      <Calendar />
      <Paintings />
      <RecordPlayer />
      <RecordMonstera />
      <IvyShelf />
      <Bookshelf />
      <ReadingCorner />
      <DustMotes />
      <Occasions />
      <Outside />

      <CameraRig />
      <Ready />
      <AdaptiveResolution />

      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.08} intensity={0.45} radius={0.7} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <HueSaturation saturation={0.04} />
        <SMAA />
        <Vignette offset={0.38} darkness={0.36} />
        <Noise blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.07} />
      </EffectComposer>
    </>
  );
}
