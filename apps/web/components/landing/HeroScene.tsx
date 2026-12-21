"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Trail } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, Noise } from "@react-three/postprocessing";
import * as THREE from "three";
import { useTheme } from "~/lib/useTheme";

/* ------------------------------------------------------------------ */
/* Self-drawing ink strokes                                           */
/* ------------------------------------------------------------------ */

const INK = ["#facc15", "#facc15", "#fde68a", "#fafafa", "#facc15", "#f59e0b"];
/** Light mode: deeper ambers and dark ink, so strokes read on paper. */
const INK_LIGHT = ["#eab308", "#ca8a04", "#f59e0b", "#18181b", "#eab308", "#d97706"];
const COLLABORATORS = [
  { name: "Maya", color: "#f472b6" },
  { name: "Leo", color: "#60a5fa" },
  { name: "Aria", color: "#4ade80" },
];

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** A wandering, hand-drawn-feeling curve inside the scene volume. */
function makeCurve(): THREE.CatmullRomCurve3 {
  const start = new THREE.Vector3(rand(-9, 9), rand(-5, 5), rand(-10, 2));
  const pts = [start];
  let dir = new THREE.Vector3(rand(-1, 1), rand(-0.6, 0.6), rand(-0.3, 0.3)).normalize();
  const n = Math.floor(rand(5, 9));
  for (let i = 0; i < n; i++) {
    dir = dir.add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.9, 0.9), rand(-0.4, 0.4))).normalize();
    pts.push(pts[pts.length - 1]!.clone().addScaledVector(dir, rand(1.2, 2.6)));
  }
  return new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.5);
}

interface StrokeState {
  curve: THREE.CatmullRomCurve3;
  geometry: THREE.TubeGeometry;
  total: number;
  start: number;
  drawFor: number;
  holdFor: number;
  color: string;
}

const SEGMENTS = 160;
const RADIAL = 6;

function newStroke(now: number, color: string, delay = 0): StrokeState {
  const curve = makeCurve();
  const radius = rand(0.025, 0.07);
  const geometry = new THREE.TubeGeometry(curve, SEGMENTS, radius, RADIAL, false);
  const total = geometry.index ? geometry.index.count : 0;
  geometry.setDrawRange(0, 0);
  return { curve, geometry, total, start: now + delay, drawFor: rand(2.2, 4.5), holdFor: rand(2, 5), color };
}

/** Collaborator name as a sprite, so it lives in the scene (no DOM, no z-index fights). */
function NameTag({ name, color }: { name: string; color: string }) {
  const texture = useMemo(() => {
    const scale = 4;
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    ctx.font = `600 ${13 * scale}px system-ui, sans-serif`;
    const w = Math.ceil(ctx.measureText(name).width) + 18 * scale;
    const h = 26 * scale;
    c.width = w;
    c.height = h;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 8 * scale);
    ctx.fill();
    ctx.fillStyle = "#09090b";
    ctx.font = `600 ${13 * scale}px system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillText(name, 9 * scale, h / 2 + scale);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { t, aspect: w / h };
  }, [name, color]);
  useEffect(() => () => texture.t.dispose(), [texture]);
  const height = 0.32;
  return (
    <sprite position={[0.25 + (height * texture.aspect) / 2, 0.28, 0]} scale={[height * texture.aspect, height, 1]}>
      <spriteMaterial map={texture.t} transparent toneMapped={false} depthWrite={false} />
    </sprite>
  );
}

function Stroke({ index, collaborator, still, ink }: { index: number; collaborator?: (typeof COLLABORATORS)[number]; still: boolean; ink: string[] }) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const head = useRef<THREE.Group>(null);
  const color = collaborator?.color ?? ink[index % ink.length]!;
  const [stroke, setStroke] = useState(() => newStroke(0, color, still ? 0 : index * 0.45));

  useEffect(() => () => stroke.geometry.dispose(), [stroke]);

  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    const s = stroke;
    if (still) {
      s.geometry.setDrawRange(0, s.total);
      return;
    }
    const t = now - s.start;
    const fadeFor = 1.2;
    let progress = 0;
    let opacity = 1;
    if (t < 0) progress = 0;
    else if (t < s.drawFor) progress = 1 - Math.pow(1 - t / s.drawFor, 2.2);
    else if (t < s.drawFor + s.holdFor) progress = 1;
    else if (t < s.drawFor + s.holdFor + fadeFor) {
      progress = 1;
      opacity = 1 - (t - s.drawFor - s.holdFor) / fadeFor;
    } else {
      // Recycle with a new path.
      setStroke(newStroke(now, color, rand(0, 1.5)));
      return;
    }
    // Index buffer is ordered along the tube, so the draw range reveals it like ink.
    const count = Math.floor((s.total * progress) / (RADIAL * 6)) * RADIAL * 6;
    s.geometry.setDrawRange(0, count);
    if (material.current) material.current.opacity = opacity * (collaborator ? 1 : 0.92);
    if (head.current) {
      const p = s.curve.getPointAt(Math.min(0.999, Math.max(0.001, progress)));
      head.current.position.copy(p);
      head.current.visible = progress > 0.01 && progress < 1 && opacity > 0.5;
    }
  });

  return (
    <>
      <mesh ref={mesh} geometry={stroke.geometry}>
        <meshBasicMaterial ref={material} color={color} transparent toneMapped={false} />
      </mesh>
      {collaborator && (
        <group ref={head} visible={false}>
          <mesh>
            <sphereGeometry args={[0.09, 16, 16]} />
            <meshBasicMaterial color={collaborator.color} toneMapped={false} />
          </mesh>
          <NameTag name={collaborator.name} color={collaborator.color} />
        </group>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The visitor's own ink: a glowing trail that follows the pointer    */
/* ------------------------------------------------------------------ */

function PointerInk() {
  const ref = useRef<THREE.Mesh>(null);
  const { viewport, camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ pointer }) => {
    if (!ref.current) return;
    // Project the pointer onto a plane 6 units in front of the camera.
    const vp = viewport.getCurrentViewport(camera, new THREE.Vector3(0, 0, camera.position.z - 6));
    target.set((pointer.x * vp.width) / 2, (pointer.y * vp.height) / 2, camera.position.z - 6);
    ref.current.position.lerp(target, 0.18);
  });
  return (
    <Trail width={1.4} length={7} color="#facc15" attenuation={(w) => w * w} decay={1.2}>
      <mesh ref={ref}>
        <sphereGeometry args={[0.05, 12, 12]} />
        <meshBasicMaterial color="#fff7cc" toneMapped={false} />
      </mesh>
    </Trail>
  );
}

/* ------------------------------------------------------------------ */
/* Camera: pointer parallax + scroll dolly                            */
/* ------------------------------------------------------------------ */

function CameraRig({ still }: { still: boolean }) {
  const { camera } = useThree();
  const scroll = useRef(0);
  useEffect(() => {
    const onScroll = () => {
      scroll.current = Math.min(1, window.scrollY / window.innerHeight);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useFrame(({ pointer, clock }, delta) => {
    const k = 1 - Math.pow(0.001, delta);
    const drift = still ? 0 : Math.sin(clock.elapsedTime * 0.15) * 0.4;
    const tx = (still ? 0 : pointer.x * 1.4) + drift;
    const ty = still ? 0 : pointer.y * 0.8;
    const tz = 9 - scroll.current * 6;
    camera.position.x += (tx - camera.position.x) * k;
    camera.position.y += (ty - camera.position.y) * k;
    camera.position.z += (tz - camera.position.z) * k;
    camera.lookAt(0, 0, -4);
  });
  return null;
}

function Dust({ count = 600 }: { count?: number }) {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = rand(-16, 16);
      arr[i * 3 + 1] = rand(-10, 10);
      arr[i * 3 + 2] = rand(-20, 6);
    }
    return arr;
  }, [count]);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.01;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.03} color="#a1a1aa" transparent opacity={0.6} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/* ------------------------------------------------------------------ */

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function HeroScene({ className = "" }: { className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [supported, setSupported] = useState(true);
  const [still, setStill] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const light = useTheme().theme === "light";
  const bg = light ? "#f6f5f1" : "#070708";

  useEffect(() => {
    setSupported(webglAvailable());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setStill(mq.matches);
    const onChange = () => setStill(mq.matches);
    mq.addEventListener("change", onChange);
    const nav = navigator as Navigator & { deviceMemory?: number };
    setLowPower((nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || window.innerWidth < 640);
    // Stop rendering while the hero is off screen.
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { rootMargin: "100px" });
    if (wrap.current) io.observe(wrap.current);
    return () => {
      mq.removeEventListener("change", onChange);
      io.disconnect();
    };
  }, []);

  if (!supported) {
    return (
      <div
        className={className}
        style={{ background: "radial-gradient(60% 50% at 70% 40%, rgba(250,204,21,.18), transparent 70%), var(--land-bg)" }}
      />
    );
  }

  const strokes = lowPower ? 7 : 12;

  return (
    <div ref={wrap} className={className} aria-hidden>
      <Canvas
        dpr={[1, lowPower ? 1.25 : 1.75]}
        frameloop={visible ? (still ? "demand" : "always") : "never"}
        camera={{ position: [0, 0, 9], fov: 50, near: 0.1, far: 60 }}
        gl={{ antialias: false, powerPreference: "high-performance", alpha: true }}
      >
        <fog key={bg} attach="fog" args={[bg, 8, 26]} />
        <CameraRig still={still} />
        <Dust count={lowPower ? 250 : 600} />
        {Array.from({ length: strokes }, (_, i) => (
          <Stroke key={`${light}-${i}`} index={i} still={still} ink={light ? INK_LIGHT : INK} collaborator={i < COLLABORATORS.length ? COLLABORATORS[i] : undefined} />
        ))}
        {!still && <PointerInk />}
        {light ? (
          // Bloom and a dark vignette wash out or muddy a light page; keep only the grain.
          <EffectComposer multisampling={0}>
            <Noise opacity={0.03} />
          </EffectComposer>
        ) : (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={lowPower ? 0.9 : 1.4} luminanceThreshold={0.15} luminanceSmoothing={0.3} radius={0.75} />
            <Noise opacity={0.035} />
            <Vignette eskil={false} offset={0.25} darkness={0.85} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
