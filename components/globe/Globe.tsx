"use client";

/**
 * The hero's one effect: a dotted globe in three.js where every in-person hackathon is a pulsing point
 * (hot coral when it closes within 3 days, lime otherwise), online events orbit as a ring of particles,
 * and every few seconds an arc links two events. Drag to turn it.
 *
 * Budget rules (design kit, effects-usage.md / motion.md): one WebGL context, created only in the browser
 * and lazy-loaded; it stops drawing when off screen or in a background tab; it has a pause button
 * (it moves for more than 5 s); under reduced motion it draws one still frame; without WebGL a CSS still.
 */
import { useEffect, useRef, useState } from "react";
import type { GlobePoint } from "./points";
import { LAKES, LAND } from "./land";

interface Props {
  points: GlobePoint[];
  online: number;
}

interface Api {
  setData(points: GlobePoint[], online: number): void;
  setPaused(p: boolean): void;
  dispose(): void;
}

const DEG = Math.PI / 180;
const LIME = 0xdafa9c;
const HOT = 0xff7a59;
const INK = 0xffffff;

/** lon/lat (degrees) to a point on a sphere of radius r; lon 0 faces +z (the camera). */
function toVec(lon: number, lat: number, r = 1): [number, number, number] {
  const p = lat * DEG, l = lon * DEG;
  return [r * Math.cos(p) * Math.sin(l), r * Math.sin(p), r * Math.cos(p) * Math.cos(l)];
}

/** 360x180 land mask rasterised from the coastline polygons, sampled per dot. */
function landMask(): ((lon: number, lat: number) => boolean) | null {
  try {
    const w = 360, h = 180;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    const fill = (poly: number[], off: number) => {
      x.beginPath();
      x.moveTo(poly[0] + 180 + off, 90 - poly[1]);
      for (let i = 2; i < poly.length; i += 2) x.lineTo(poly[i] + 180 + off, 90 - poly[i + 1]);
      x.closePath();
      x.fill();
    };
    x.fillStyle = "#fff";
    for (const off of [-360, 0, 360]) for (const p of LAND) fill(p, off);
    x.globalCompositeOperation = "destination-out";
    for (const p of LAKES) fill(p, 0);
    const d = x.getImageData(0, 0, w, h).data;
    return (lon, lat) => {
      const u = Math.min(w - 1, Math.max(0, Math.floor(lon + 180)));
      const v = Math.min(h - 1, Math.max(0, Math.floor(90 - lat)));
      return d[(v * w + u) * 4 + 3] > 127;
    };
  } catch {
    return null;
  }
}

/**
 * The still picture shown when WebGL is missing or a shader is rejected: the same dotted globe, India in front,
 * drawn once on a 2D canvas with the event points on it.
 */
function drawStill(canvas: HTMLCanvasElement, points: GlobePoint[]) {
  const box = canvas.parentElement!;
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const x = canvas.getContext("2d");
  if (!x) return;
  x.scale(dpr, dpr);
  const R = Math.min(w, h) * 0.4, cx = w / 2, cy = h / 2;
  const lon0 = 78 * DEG, lat0 = 20 * DEG;
  // Orthographic projection centred on lon0/lat0; returns null for the far side.
  const proj = (lon: number, lat: number): [number, number, number] | null => {
    const l = lon * DEG - lon0, p = lat * DEG;
    const cosc = Math.sin(lat0) * Math.sin(p) + Math.cos(lat0) * Math.cos(p) * Math.cos(l);
    if (cosc < 0) return null;
    return [cx + R * Math.cos(p) * Math.sin(l), cy - R * (Math.cos(lat0) * Math.sin(p) - Math.sin(lat0) * Math.cos(p) * Math.cos(l)), cosc];
  };
  const g = x.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R * 1.08);
  g.addColorStop(0, "rgba(218,250,156,0.10)");
  g.addColorStop(0.85, "rgba(218,250,156,0.02)");
  g.addColorStop(1, "rgba(218,250,156,0.18)");
  x.fillStyle = g;
  x.beginPath();
  x.arc(cx, cy, R * 1.04, 0, Math.PI * 2);
  x.fill();
  const mask = landMask();
  const N = 9000, golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, rr = Math.sqrt(1 - y * y), th = golden * i;
    const lat = Math.asin(y) / DEG, lon = Math.atan2(Math.cos(th) * rr, Math.sin(th) * rr) / DEG;
    if (mask ? !mask(lon, lat) : i % 3) continue;
    const q = proj(lon, lat);
    if (!q) continue;
    x.fillStyle = `rgba(255,255,255,${(0.12 + 0.5 * q[2]).toFixed(3)})`;
    x.beginPath();
    x.arc(q[0], q[1], 0.6 + 0.6 * q[2], 0, Math.PI * 2);
    x.fill();
  }
  for (const pt of points) {
    const q = proj(pt.lon, pt.lat);
    if (!q) continue;
    x.fillStyle = pt.urgent ? "#ff7a59" : "#dafa9c";
    x.shadowColor = x.fillStyle;
    x.shadowBlur = 8;
    x.beginPath();
    x.arc(q[0], q[1], 2.6, 0, Math.PI * 2);
    x.fill();
  }
  x.shadowBlur = 0;
}

const DOT_VERT = /* glsl */ `
  uniform float uSize;
  uniform float uScale;
  uniform float uCam;
  attribute float aBright;
  varying float vFacing;
  varying float vBright;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelViewMatrix) * position);
    vFacing = dot(n, normalize(-mv.xyz));
    vBright = aBright;
    gl_PointSize = uSize * uScale * (0.55 + 0.45 * max(vFacing, 0.0)) * (uCam / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const DOT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vFacing;
  varying float vBright;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float front = smoothstep(-0.2, 0.55, vFacing);
    gl_FragColor = vec4(uColor, smoothstep(0.5, 0.15, d) * mix(0.05, 0.62, front) * vBright);
  }
`;

const MARK_VERT = /* glsl */ `
  uniform float uScale;
  uniform float uCam;
  attribute float aHot;
  attribute float aPhase;
  varying float vFacing;
  varying float vHot;
  varying float vPhase;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelViewMatrix) * position);
    vFacing = dot(n, normalize(-mv.xyz));
    vHot = aHot;
    vPhase = aPhase;
    gl_PointSize = 30.0 * uScale * (uCam / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const MARK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLime;
  uniform vec3 uHot;
  varying float vFacing;
  varying float vHot;
  varying float vPhase;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float front = smoothstep(0.0, 0.35, vFacing);
    float speed = mix(0.35, 0.7, vHot);
    float r = fract(uTime * speed + vPhase);
    float ring = smoothstep(0.035, 0.0, abs(d - r * 0.48)) * (1.0 - r);
    float core = smoothstep(0.11, 0.05, d);
    float halo = smoothstep(0.3, 0.0, d) * 0.18;
    vec3 col = mix(uLime, uHot, vHot);
    gl_FragColor = vec4(col, (core + ring * 0.75 + halo) * front);
  }
`;

const HALO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const HALO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = pow(1.0 - max(dot(vN, vV), 0.0), 2.6);
    gl_FragColor = vec4(uColor, f * 0.28);
  }
`;

async function mount(host: HTMLElement, onFail: () => void): Promise<Api | null> {
  const THREE = await import("three");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer: InstanceType<typeof THREE.WebGLRenderer>;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    onFail();
    return null;
  }
  // A GPU that rejects a shader (strict GLSL ES drivers) must fall back to the CSS still, not an empty box.
  renderer.debug.onShaderError = () => onFail();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    onFail();
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 4.6);

  // Tilt (view) wraps spin (the earth turning), so dragging spins around the earth's own axis.
  const tilt = new THREE.Group();
  tilt.rotation.x = 20 * DEG; // centre on India's latitude
  const earth = new THREE.Group();
  const START = -78 * DEG; // India facing the viewer
  earth.rotation.y = START;
  tilt.add(earth);
  scene.add(tilt);

  // ---- land dots on a Fibonacci lattice
  const mask = landMask();
  const N = 14000;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const pos: number[] = [];
  const bright: number[] = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const rr = Math.sqrt(1 - y * y);
    const th = golden * i;
    const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
    const lat = Math.asin(y) / DEG;
    const lon = Math.atan2(x, z) / DEG;
    const land = mask ? mask(lon, lat) : i % 3 === 0;
    if (!land) continue;
    pos.push(x, y, z);
    // India a touch brighter: that's where most of the list is.
    bright.push(lon > 68 && lon < 97 && lat > 7 && lat < 36 ? 1.35 : 1);
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  dotGeo.setAttribute("aBright", new THREE.Float32BufferAttribute(bright, 1));
  const scaleU = { value: 1 };
  const camU = { value: 4.6 };
  const dotMat = new THREE.ShaderMaterial({
    vertexShader: DOT_VERT,
    fragmentShader: DOT_FRAG,
    uniforms: { uSize: { value: 2.4 }, uScale: scaleU, uCam: camU, uColor: { value: new THREE.Color(INK) } },
    transparent: true,
    depthWrite: false,
  });
  earth.add(new THREE.Points(dotGeo, dotMat));

  // ---- rim glow
  const haloMat = new THREE.ShaderMaterial({
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    uniforms: { uColor: { value: new THREE.Color(LIME) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloGeo = new THREE.SphereGeometry(1.06, 64, 64);
  tilt.add(new THREE.Mesh(haloGeo, haloMat));

  // ---- event markers
  const timeU = { value: 0 };
  const markMat = new THREE.ShaderMaterial({
    vertexShader: MARK_VERT,
    fragmentShader: MARK_FRAG,
    uniforms: { uTime: timeU, uScale: scaleU, uCam: camU, uLime: { value: new THREE.Color(LIME) }, uHot: { value: new THREE.Color(HOT) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const markGeo = new THREE.BufferGeometry();
  const markers = new THREE.Points(markGeo, markMat);
  earth.add(markers);

  // ---- online events: a ring of particles in orbit
  const ringGroup = new THREE.Group();
  ringGroup.rotation.set(1.3, 0, 0.32);
  tilt.add(ringGroup);
  const ringMat = new THREE.PointsMaterial({ color: LIME, size: 0.022, transparent: true, opacity: 0.75, depthWrite: false });
  const ringGeo = new THREE.BufferGeometry();
  ringGroup.add(new THREE.Points(ringGeo, ringMat));

  let pts: GlobePoint[] = [];
  function setData(points: GlobePoint[], online: number) {
    pts = points;
    const p: number[] = [], hot: number[] = [], ph: number[] = [];
    points.forEach((g, i) => {
      p.push(...toVec(g.lon, g.lat, 1.004));
      hot.push(g.urgent ? 1 : 0);
      ph.push((i * 0.618) % 1);
    });
    markGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    markGeo.setAttribute("aHot", new THREE.Float32BufferAttribute(hot, 1));
    markGeo.setAttribute("aPhase", new THREE.Float32BufferAttribute(ph, 1));
    markGeo.computeBoundingSphere();
    const n = Math.min(600, Math.max(40, online * 3));
    const rp: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.05;
      const rad = 1.18 + Math.sin(i * 78.233) * 0.025;
      rp.push(Math.cos(a) * rad, Math.sin(i * 3.7) * 0.02, Math.sin(a) * rad);
    }
    ringGeo.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3));
    ringGeo.computeBoundingSphere();
    draw();
  }

  // ---- arcs between two events, one every few seconds
  type Arc = { line: InstanceType<typeof THREE.Line>; born: number };
  const arcs: Arc[] = [];
  const ARC_DRAW = 1.4, ARC_HOLD = 0.9, ARC_FADE = 0.9, SEG = 64;
  let nextArc = 1.2;
  function spawnArc(t: number) {
    if (pts.length < 2) return;
    const a = pts[Math.floor(Math.random() * pts.length)];
    let b = pts[Math.floor(Math.random() * pts.length)];
    for (let k = 0; k < 6 && Math.abs(a.lon - b.lon) + Math.abs(a.lat - b.lat) < 8; k++) b = pts[Math.floor(Math.random() * pts.length)];
    const va = new THREE.Vector3(...toVec(a.lon, a.lat, 1.004));
    const vb = new THREE.Vector3(...toVec(b.lon, b.lat, 1.004));
    const mid = va.clone().add(vb).normalize().multiplyScalar(1 + va.distanceTo(vb) * 0.32);
    const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(SEG));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({ color: LIME, transparent: true, opacity: 0.8, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    earth.add(line);
    arcs.push({ line, born: t });
  }
  function stepArcs(t: number) {
    if (t > nextArc) {
      spawnArc(t);
      nextArc = t + 2.6;
    }
    for (let i = arcs.length - 1; i >= 0; i--) {
      const { line, born } = arcs[i];
      const age = t - born;
      const mat = line.material as InstanceType<typeof THREE.LineBasicMaterial>;
      const ease = (s: number) => 1 - Math.pow(1 - s, 3);
      line.geometry.setDrawRange(0, Math.ceil(ease(Math.min(1, age / ARC_DRAW)) * (SEG + 1)));
      mat.opacity = age < ARC_DRAW + ARC_HOLD ? 0.8 : 0.8 * Math.max(0, 1 - (age - ARC_DRAW - ARC_HOLD) / ARC_FADE);
      if (age > ARC_DRAW + ARC_HOLD + ARC_FADE) {
        earth.remove(line);
        line.geometry.dispose();
        mat.dispose();
        arcs.splice(i, 1);
      }
    }
  }

  // ---- size
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Fit the globe and its orbit ring (radius ~1.22) inside the box whatever its shape, with a small margin.
    const halfFov = Math.tan((camera.fov / 2) * DEG);
    camera.position.z = 1.3 / (halfFov * Math.min(1, w / h));
    camU.value = camera.position.z;
    // Dot sizes follow the globe's radius on screen, so it looks the same in a wide or a narrow box.
    const radiusPx = h / 2 / (halfFov * camera.position.z);
    scaleU.value = (renderer.getPixelRatio() * radiusPx) / 240;
    draw();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // ---- drag to spin, with a little inertia
  let dragging = false, lastX = 0, vel = 0, spinOffset = 0;
  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    vel = 0;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    vel = dx * 0.006;
    spinOffset += vel;
    if (!running()) draw();
  };
  const onUp = () => (dragging = false);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);

  // ---- loop
  let paused = false, visible = true, raf = 0, t = 0, last = performance.now();
  const running = () => !paused && visible && !reduced && !document.hidden;
  function draw() {
    // ~0.02 rad/s: a full turn in about five minutes, so India (most of the list) stays in view a while.
    earth.rotation.y = START + t * 0.02 + spinOffset;
    ringGroup.rotation.y = t * 0.12;
    timeU.value = t;
    renderer.render(scene, camera);
  }
  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (!dragging) {
      spinOffset += vel;
      vel *= 0.94;
    }
    stepArcs(t);
    draw();
    if (running()) raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (running() && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    kick();
  });
  io.observe(host);
  const onVis = () => kick();
  document.addEventListener("visibilitychange", onVis);

  if (reduced) t = 4; // one still frame with the rings part-way out
  resize();
  kick();

  return {
    setData,
    setPaused(p) {
      paused = p;
      kick();
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      for (const a of arcs) {
        a.line.geometry.dispose();
        (a.line.material as InstanceType<typeof THREE.LineBasicMaterial>).dispose();
      }
      [dotGeo, markGeo, ringGeo, haloGeo].forEach((g) => g.dispose());
      [dotMat, markMat, ringMat, haloMat].forEach((m) => m.dispose());
      renderer.dispose();
      canvas.remove();
    },
  };
}

export default function Globe({ points, online }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const api = useRef<Api | null>(null);
  const latest = useRef({ points, online });
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    let cancelled = false;
    let broke = false; // set when WebGL fails, even before mount() has resolved
    const fail = () => {
      broke = true;
      setFailed(true);
    };
    mount(host.current!, fail)
      .then((a) => {
        if (cancelled || broke) return a?.dispose();
        api.current = a;
        a?.setData(latest.current.points, latest.current.online);
      })
      .catch(fail);
    return () => {
      cancelled = true;
      api.current?.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = { points, online };
    api.current?.setData(points, online);
  }, [points, online]);

  useEffect(() => api.current?.setPaused(paused), [paused]);

  // WebGL failed: tear the canvas down and draw the still picture instead (and again when the data changes).
  useEffect(() => {
    if (!failed) return;
    api.current?.dispose();
    api.current = null;
    if (still.current) drawStill(still.current, points);
  }, [failed, points]);

  return (
    <div className={`globe ${failed ? "globe--still" : ""}`}>
      <div ref={host} className="globe__stage">
        {failed && <canvas ref={still} className="globe__still" aria-hidden />}
      </div>
      {!failed && !reduced && (
        <button
          type="button"
          className="globe__pause"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? "Play the globe animation" : "Pause the globe animation"}
        >
          {paused ? (
            <svg viewBox="0 0 16 16" aria-hidden><path d="M5 3.5v9l7-4.5z" fill="currentColor" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden><path d="M5 3.5h2v9H5zM9 3.5h2v9H9z" fill="currentColor" /></svg>
          )}
        </button>
      )}
    </div>
  );
}
