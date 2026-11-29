"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { createCloth } from "@/components/home/banner-cloth";

/*
  Live-wallpaper banner. The still header-banner.jpg (2100×525) is brought to life
  with layered canvas effects instead of a heavy GIF/video:
    - slow cinematic camera push (CSS, inside the fixed box) + thunder shake
    - hair, sleeves and hakama sway in the wind (WebGL warp, banner-cloth.ts)
    - three depths of wind-blown rain + splashes on the street
    - drifting ground fog, light airy mist wisps rolling through, floating
      particles and soft lamp light-cones, all pushed by wind gusts
    - a shimmering wet-floor reflection
    - flickering city windows, pulsing demon eyes, breathing sword glow
    - electric arcs and sparks crackling along the blade
    - raindrops on the camera lens that slide down and catch the light
    - lightning: forked bolts that relight the scene, distant sheet flashes,
      and click / tap anywhere to call a strike: sparks + eyes flare outward
  All points are % of the source image, mapped with the same object-cover crop
  as the image, so they stay on target at every box width.
*/

const IMG_W = 2100;
const IMG_H = 525;

const EYES: [number, number][] = [
  [0.2, 58.8], [3.7, 59.2], [7.7, 52.5], [8.3, 52.9], [10.6, 59.7], [13.3, 61.1],
  [15.9, 61.5], [18.8, 56.7], [22.0, 60.3], [24.9, 57.2], [30.4, 49.9], [31.4, 50.6],
  [33.7, 60.5], [34.5, 60.9], [38.8, 59.7], [60.0, 62.5], [65.0, 57.8], [65.5, 57.8],
  [68.1, 51.4], [69.0, 51.3], [73.7, 57.3], [74.3, 57.4], [77.9, 60.3], [80.9, 56.7],
  [84.0, 61.5], [89.4, 59.9], [91.6, 54.6], [92.2, 54.4], [95.7, 60.3], [99.0, 59.3],
];

const LIGHTS: [number, number][] = [
  [82.8, 40.8], [39.4, 16.4], [66.2, 48.3], [32.7, 12.8], [82.5, 2.4], [62.4, 34.1], [6.7, 39.8],
  [12.6, 49.3], [84.6, 2.6], [32.5, 1.7], [10.2, 29.0], [89.2, 45.7], [17.5, 49.5], [88.3, 33.2],
  [7.9, 41.9], [37.1, 15.3], [84.7, 30.4], [8.8, 43.7], [95.9, 20.9], [7.4, 41.4], [8.7, 26.9],
  [59.4, 12.6], [18.3, 31.7], [25.6, 32.7], [29.4, 32.0], [99.0, 15.8], [90.2, 30.8], [71.2, 15.8],
  [73.8, 8.7], [85.4, 31.2], [87.1, 3.9], [10.2, 30.7], [91.4, 43.7], [31.1, 31.5], [6.3, 39.4],
  [67.3, 30.3], [5.0, 17.9], [9.5, 44.5], [64.2, 29.9], [12.8, 27.3], [2.9, 14.3], [71.3, 29.3],
  [10.4, 23.0], [84.5, 38.4], [98.9, 18.2], [15.1, 40.9], [68.0, 30.6],
];

const BLADE: [[number, number], [number, number]] = [[57.0, 71.8], [64.3, 99.6]];
const GROUND_Y = 84; // % — where the wet street starts

type Pt = [number, number];
type Drop = { x: number; y: number; len: number; speed: number; alpha: number; width: number; layer: number };
type Splash = { x: number; y: number; r: number; life: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number };
type Arc = { pts: Pt[]; life: number };
type LensDrop = { x: number; y: number; r: number; vy: number; stick: number; trail: number };
type Wave = { x: number; y: number; t0: number };
type Mote = { x: number; y: number; vx: number; vy: number; r: number; ph: number };

const HERO: Pt = [50.5, 52]; // swordsman centre, kept clear of mist
// Walkway lamps that cast soft light-cones (x%, y%)
const LAMPS: Pt[] = [[3.5, 36], [9.5, 41], [16, 46], [84.5, 38.5], [90.5, 42.5], [96.5, 37]];

/* Tileable fractal value noise -> soft mist texture (generated once). */
function makeMist(tw: number, th: number, cells: number, seed: number) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lattices = Array.from({ length: 5 }, (_, o) => {
    const cx = cells * 2 ** o;
    const cy = Math.max(2, Math.round((cells * th) / tw)) * 2 ** o;
    return { cx, cy, v: Array.from({ length: cx * cy }, rnd) };
  });
  const sm = (t: number) => t * t * (3 - 2 * t);
  const c = document.createElement("canvas");
  c.width = tw; c.height = th;
  const g = c.getContext("2d")!;
  const img = g.createImageData(tw, th);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      let n = 0, amp = 0.55, norm = 0;
      for (const L of lattices) {
        const fx = (x / tw) * L.cx, fy = (y / th) * L.cy;
        const x0 = Math.floor(fx) % L.cx, y0 = Math.floor(fy) % L.cy;
        const x1 = (x0 + 1) % L.cx, y1 = (y0 + 1) % L.cy; // wrap -> seamless
        const sx = sm(fx - Math.floor(fx)), sy = sm(fy - Math.floor(fy));
        const v = (xx: number, yy: number) => L.v[yy * L.cx + xx];
        const top = v(x0, y0) * (1 - sx) + v(x1, y0) * sx;
        const bot = v(x0, y1) * (1 - sx) + v(x1, y1) * sx;
        n += (top * (1 - sy) + bot * sy) * amp;
        norm += amp;
        amp *= 0.5;
      }
      const a = Math.max(0, Math.min(1, (n / norm - 0.32) / 0.5));
      const i = (y * tw + x) * 4;
      img.data[i] = 175; img.data[i + 1] = 188; img.data[i + 2] = 210;
      img.data[i + 3] = Math.round(a * a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function BannerFx() {
  const rootRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgWrapRef = useRef<HTMLDivElement>(null);
  const clothRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const shaker = shakeRef.current;
    const canvas = canvasRef.current;
    const imgWrap = imgWrapRef.current;
    if (!root || !shaker || !canvas || !imgWrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const clothCanvas = clothRef.current;
    const cloth = clothCanvas
      ? createCloth(clothCanvas, "/assets/header-banner.jpg", () => (clothCanvas.style.opacity = "1"))
      : null;

    let w = 0, h = 0, scale = 1, ox = 0, oy = 0;
    let drops: Drop[] = [];
    let lens: LensDrop[] = [];
    let motes: Mote[] = [];
    const mistFar = makeMist(512, 128, 4, 7);
    const mistNear = makeMist(512, 128, 3, 91);
    const mistCanvas = document.createElement("canvas");
    const mctx = mistCanvas.getContext("2d")!;
    let mistOffA = 0, mistOffB = 300;
    const splashes: Splash[] = [];
    const sparks: Spark[] = [];
    const arcs: Arc[] = [];
    const waves: Wave[] = [];
    let raf = 0;
    let onScreen = true;
    let tabVisible = !document.hidden;
    let flash = 0;
    let sheet = 0; // distant, boltless flicker
    let shake = 0;
    let bolt: Pt[][] = [];
    let nextFlash = performance.now() + 3500 + Math.random() * 3000;
    let nextSheet = performance.now() + 2000 + Math.random() * 3000;
    let last = performance.now();
    const eyePh = EYES.map(() => Math.random() * Math.PI * 2);
    const lightPh = LIGHTS.map(() => Math.random() * 1000);
    const lightDead = LIGHTS.map(() => Math.random() < 0.15);

    // Fog banks: a few huge soft ellipses drifting along the street
    const FOG = Array.from({ length: 9 }, (_, i) => ({
      x: i / 9 + Math.random() * 0.08,
      y: 0.72 + Math.random() * 0.22,
      r: 0.12 + Math.random() * 0.1,
      sp: (0.6 + Math.random() * 0.8) * (Math.random() < 0.5 ? 1 : 0.7),
      a: 0.05 + Math.random() * 0.05,
    }));

    const map = (px: number, py: number): Pt => [
      ox + (px / 100) * IMG_W * scale,
      oy + (py / 100) * IMG_H * scale,
    ];

    const newDrop = (anywhere: boolean): Drop => {
      const layer = Math.random() < 0.6 ? 0 : Math.random() < 0.78 ? 1 : 2; // far / mid / near
      return {
        x: Math.random() * (w + 80) - 20,
        y: anywhere ? Math.random() * h : -30 - Math.random() * 40,
        len: [7, 13, 22][layer] + Math.random() * 6,
        speed: [6, 10, 16][layer] + Math.random() * 3,
        alpha: [0.12, 0.22, 0.32][layer] + Math.random() * 0.08,
        width: [0.6, 1, 1.5][layer],
        layer,
      };
    };

    const newLens = (top: boolean): LensDrop => ({
      x: Math.random() * w,
      y: top ? -10 : Math.random() * h,
      r: 1.6 + Math.random() * 3.2,
      vy: 0,
      stick: 30 + Math.random() * 200,
      trail: 0,
    });

    const newMote = (): Mote => ({
      x: Math.random() * w,
      y: h * (0.1 + Math.random() * 0.9),
      vx: -0.1 - Math.random() * 0.2,
      vy: (Math.random() - 0.5) * 0.08,
      r: 0.4 + Math.random() * 1.1,
      ph: Math.random() * Math.PI * 2,
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cloth?.resize(w, h, dpr);
      scale = Math.max(w / IMG_W, h / IMG_H);
      ox = (w - IMG_W * scale) / 2;
      oy = (h - IMG_H * scale) / 2;
      drops = Array.from({ length: Math.round((w * h) / 1050) }, () => newDrop(true));
      lens = Array.from({ length: Math.max(4, Math.round(w / 110)) }, () => newLens(false));
      motes = Array.from({ length: Math.round(w / 14) }, newMote);
      // mist renders at half resolution: it's soft anyway
      mistCanvas.width = Math.max(1, Math.round(w / 2));
      mistCanvas.height = Math.max(1, Math.round(h / 2));
    };

    const jagged = (from: Pt, to: Pt, steps: number, rough: number): Pt[] => {
      const pts: Pt[] = [from];
      for (let i = 1; i < steps; i++) {
        const p = i / steps;
        pts.push([
          from[0] + (to[0] - from[0]) * p + (Math.random() - 0.5) * rough,
          from[1] + (to[1] - from[1]) * p + (Math.random() - 0.5) * rough * 0.4,
        ]);
      }
      pts.push(to);
      return pts;
    };

    const makeBolt = (target?: Pt) => {
      const tx = target ? target[0] : w * (0.15 + Math.random() * 0.7);
      const ty = target ? target[1] : h * (0.3 + Math.random() * 0.15);
      const sx = tx + (Math.random() - 0.5) * w * 0.12;
      const main = jagged([sx, -5], [tx, ty], Math.max(6, Math.round(ty / 9)), 22);
      const branches: Pt[][] = [main];
      for (let b = 0; b < (target ? 3 : 2); b++) {
        const start = main[1 + Math.floor(Math.random() * Math.max(1, main.length - 3))];
        const dir = Math.random() < 0.5 ? -1 : 1;
        const end: Pt = [start[0] + dir * (25 + Math.random() * 45), start[1] + 20 + Math.random() * 35];
        branches.push(jagged(start, end, 5, 12));
      }
      return branches;
    };

    const strike = (target?: Pt) => {
      flash = 1;
      bolt = makeBolt(target);
      shake = target ? 1 : 0.6;
      const hit = target ?? bolt[0][bolt[0].length - 1];
      waves.push({ x: hit[0], y: hit[1], t0: performance.now() });
      if (target) {
        for (let i = 0; i < 26; i++) {
          const ang = -Math.PI * Math.random();
          const sp = 1.5 + Math.random() * 4;
          sparks.push({ x: hit[0], y: hit[1], vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1 });
        }
      }
    };

    const glowDot = (x: number, y: number, r: number, inner: string, outer: string) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const strokePath = (pts: Pt[]) => {
      ctx.beginPath();
      pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    };

    const drawMist = (tex: HTMLCanvasElement, offset: number, alpha: number, stretch: number) => {
      const fw = mistCanvas.width, fh = mistCanvas.height;
      const tileH = fh * stretch;
      const tileW = tileH * (tex.width / tex.height);
      const off = ((offset % tileW) + tileW) % tileW;
      mctx.globalAlpha = alpha;
      for (let x = -off; x < fw; x += tileW) mctx.drawImage(tex, x, fh - tileH, tileW, tileH);
      mctx.globalAlpha = 1;
    };

    /* Light, airy mist: thin in the sky, a little thicker at street level,
       pulled back around the swordsman so he stays crisp. */
    const renderMist = (t: number, light: number, wind: number, dt: number) => {
      const fw = mistCanvas.width, fh = mistCanvas.height;
      mctx.globalCompositeOperation = "source-over";
      mctx.clearRect(0, 0, fw, fh);
      mistOffA += (0.1 + wind * 0.25) * dt;
      mistOffB += (0.22 + wind * 0.45) * dt;
      const breathe = 0.8 + 0.2 * Math.sin(t / 5200);
      const lit = 1 + light * 1.2;
      drawMist(mistFar, mistOffA, Math.min(1, 0.75 * breathe * lit), 1.15);
      drawMist(mistNear, mistOffB, Math.min(1, 0.55 * breathe * lit), 0.9);

      // base haze so the air never looks fully clear
      mctx.fillStyle = `rgba(150,165,190,${0.08 * lit})`;
      mctx.fillRect(0, 0, fw, fh);

      mctx.globalCompositeOperation = "destination-in";
      const v = mctx.createLinearGradient(0, 0, 0, fh);
      v.addColorStop(0, "rgba(0,0,0,0.30)");
      v.addColorStop(0.38, "rgba(0,0,0,0.18)");
      v.addColorStop(0.62, "rgba(0,0,0,0.55)");
      v.addColorStop(0.85, "rgba(0,0,0,0.85)");
      v.addColorStop(1, "rgba(0,0,0,0.95)");
      mctx.fillStyle = v;
      mctx.fillRect(0, 0, fw, fh);

      mctx.globalCompositeOperation = "destination-out";
      const [hx, hy] = map(...HERO);
      mctx.save();
      mctx.translate(hx / 2, hy / 2);
      mctx.scale(1, 2.6);
      const r = (IMG_W * scale * 0.075) / 2;
      const g = mctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, "rgba(0,0,0,0.7)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      mctx.fillStyle = g;
      mctx.beginPath();
      mctx.arc(0, 0, r, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
      mctx.globalCompositeOperation = "source-over";
    };

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min((t - last) / 16.67, 3);
      last = t;
      if (!onScreen || !tabVisible) return;
      ctx.clearRect(0, 0, w, h);

      // wind: slow swell plus the occasional stronger gust
      const gustPulse = Math.max(0, Math.sin(t / 7300)) ** 6;
      const gust = Math.sin(t / 4200) * 0.5 + Math.sin(t / 1700) * 0.15 + gustPulse * 0.9;
      const slant = 0.16 + gust * 0.12;
      cloth?.render(t, Math.max(0, gust));
      const k = Math.max(scale * 2.2, 0.8);
      const light = Math.max(flash, sheet * 0.5);

      // Shockwave strength for an eye at (x, y): a ring expanding from each strike
      const waveBoost = (x: number, y: number) => {
        let b = 0;
        for (const wv of waves) {
          const r = (t - wv.t0) * 0.6;
          const d = Math.hypot(x - wv.x, y - wv.y);
          b += Math.exp(-((d - r) ** 2) / 900) * Math.max(0, 1 - (t - wv.t0) / 1800);
        }
        return b;
      };
      for (let i = waves.length - 1; i >= 0; i--) if (t - waves[i].t0 > 1800) waves.splice(i, 1);

      ctx.globalCompositeOperation = "lighter";

      // City windows: warm flicker, some die and come back
      LIGHTS.forEach(([lx, ly], i) => {
        const [x, y] = map(lx, ly);
        let a = 0.35 + 0.25 * Math.sin(t / 900 + lightPh[i]);
        if (lightDead[i]) a *= Math.sin(t / 2300 + lightPh[i]) > 0.3 ? 1 : 0.05;
        if (Math.random() < 0.003) a *= 0.2; // electrical stutter
        glowDot(x, y, 4 * k, `rgba(255,214,150,${a})`, "rgba(255,190,120,0)");
      });

      // Demon eyes (flare as a strike's shockwave passes them)
      EYES.forEach(([ex, ey], i) => {
        const [x, y] = map(ex, ey);
        const pulse = 0.55 + 0.45 * Math.sin(t / 650 + eyePh[i]);
        const blink = Math.sin(t / 3100 + eyePh[i] * 3) > 0.97 ? 0.1 : 1;
        const boost = waveBoost(x, y);
        const a = Math.min(1.6, pulse * blink * (1 + light * 0.6) + boost * 1.4);
        glowDot(x, y, 5 * k * (1 + boost * 0.8), `rgba(215,238,255,${0.9 * a})`, "rgba(80,150,255,0)");
        if (boost > 0.15) glowDot(x, y, 16 * k, `rgba(110,170,255,${0.25 * boost})`, "rgba(80,150,255,0)");
      });

      // Soft light-cones under the walkway lamps (rain catches the light)
      LAMPS.forEach(([lx, ly], i) => {
        const [x, y] = map(lx, ly);
        const len = h * 0.55, spread = len * 0.32;
        const a = (0.035 + 0.015 * Math.sin(t / 1100 + i)) * (1 + light);
        const g = ctx.createLinearGradient(x, y, x, y + len);
        g.addColorStop(0, `rgba(255,215,160,${a})`);
        g.addColorStop(1, "rgba(255,215,160,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - 2, y);
        ctx.lineTo(x + 2, y);
        ctx.lineTo(x + spread, y + len);
        ctx.lineTo(x - spread, y + len);
        ctx.closePath();
        ctx.fill();
      });

      // Airy mist drifting through the whole scene
      ctx.globalCompositeOperation = "source-over";
      renderMist(t, light, Math.max(0, gust), dt);
      ctx.drawImage(mistCanvas, 0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";

      // Sword: breathing glow, sliding shine, green light spilling on the wet floor
      const a1 = map(...BLADE[0]), a2 = map(...BLADE[1]);
      const glow = 0.5 + 0.5 * Math.sin(t / 900);
      const floorY = map(0, 97)[1];
      ctx.save();
      ctx.translate(a2[0], floorY);
      ctx.scale(1, 0.22);
      glowDot(0, 0, 60 * k * (0.8 + glow * 0.3), `rgba(70,255,120,${0.18 + 0.12 * glow})`, "rgba(70,255,120,0)");
      ctx.restore();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "rgba(80,255,120,0.9)";
      ctx.shadowBlur = 14 + 12 * glow;
      ctx.strokeStyle = `rgba(90,255,130,${0.25 + 0.3 * glow})`;
      ctx.lineWidth = 3;
      strokePath([a1, a2]);
      ctx.shadowBlur = 0;
      const s = ((t / 1800) % 1.6) - 0.3;
      if (s > 0 && s < 1) {
        glowDot(a1[0] + (a2[0] - a1[0]) * s, a1[1] + (a2[1] - a1[1]) * s, 10, "rgba(220,255,225,0.9)", "rgba(120,255,150,0)");
      }

      // Electric arcs crackling along the blade (more of them when lightning hits)
      if (Math.random() < 0.035 + light * 0.5) {
        const p0 = Math.random() * 0.7;
        const p1 = p0 + 0.15 + Math.random() * 0.25;
        const from: Pt = [a1[0] + (a2[0] - a1[0]) * p0, a1[1] + (a2[1] - a1[1]) * p0];
        const to: Pt = [a1[0] + (a2[0] - a1[0]) * p1, a1[1] + (a2[1] - a1[1]) * p1];
        arcs.push({ pts: jagged(from, to, 6, 9), life: 1 });
        if (Math.random() < 0.5) {
          sparks.push({ x: to[0], y: to[1], vx: (Math.random() - 0.3) * 2.5, vy: -Math.random() * 2.5, life: 1 });
        }
      }
      ctx.shadowColor = "rgba(150,255,190,1)";
      ctx.shadowBlur = 10;
      for (let i = arcs.length - 1; i >= 0; i--) {
        const ar = arcs[i];
        ctx.strokeStyle = `rgba(210,255,230,${ar.life})`;
        ctx.lineWidth = 1.1;
        strokePath(ar.pts);
        ar.life -= 0.22 * dt;
        if (ar.life <= 0) arcs.splice(i, 1);
      }
      ctx.shadowBlur = 0;

      // Sparks: little embers with gravity
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        glowDot(sp.x, sp.y, 2.2, `rgba(220,255,200,${sp.life})`, "rgba(120,255,150,0)");
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 0.12 * dt;
        sp.life -= 0.03 * dt;
        if (sp.life <= 0) sparks.splice(i, 1);
      }

      // Wet street: moving streaks of reflected light
      const gy = map(0, GROUND_Y)[1];
      for (let i = 0; i < 14; i++) {
        const sx = ((i * 137 + t * 0.012 * (1 + (i % 3))) % (w + 120)) - 60;
        const sy = gy + ((i * 53) % Math.max(h - gy, 1));
        const sa = (0.05 + 0.05 * Math.sin(t / 500 + i)) * (1 + light * 2);
        const g = ctx.createLinearGradient(sx - 40, 0, sx + 40, 0);
        g.addColorStop(0, "rgba(180,200,255,0)");
        g.addColorStop(0.5, `rgba(180,200,255,${sa})`);
        g.addColorStop(1, "rgba(180,200,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(sx - 40, sy, 80, 1.5);
      }

      ctx.globalCompositeOperation = "source-over";

      // Ground fog
      for (const f of FOG) {
        const fx = (((f.x + (t / 1000) * f.sp * 0.006) % 1.3) - 0.15) * w;
        const fy = map(0, f.y * 100)[1];
        const fr = f.r * w;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(1, 0.28);
        glowDot(0, 0, fr, `rgba(165,180,205,${f.a * (1 + light)})`, "rgba(165,180,205,0)");
        ctx.restore();
      }

      // Floating particles riding the wind, twinkling as they catch light
      ctx.globalCompositeOperation = "lighter";
      for (const m of motes) {
        const tw = 0.3 + 0.3 * Math.sin(t / 700 + m.ph);
        ctx.fillStyle = `rgba(225,232,255,${tw * 0.55 * (1 + light)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y + Math.sin(t / 1500 + m.ph) * 3, m.r, 0, Math.PI * 2);
        ctx.fill();
        m.x += (m.vx - Math.max(0, gust) * 0.6) * dt;
        m.y += m.vy * dt;
        if (m.x < -5) Object.assign(m, newMote(), { x: w + 5 });
      }
      ctx.globalCompositeOperation = "source-over";

      // Rain (far → near) and splashes
      ctx.strokeStyle = "rgb(200,215,235)";
      for (const d of drops) {
        ctx.globalAlpha = Math.min(1, d.alpha * (1 + light * 1.2));
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * slant, d.y + d.len);
        ctx.stroke();
        d.y += d.speed * dt;
        d.x -= d.speed * slant * dt;
        const landY = d.layer === 2 ? h + 20 : gy + (d.layer + 1) * (h - gy) * 0.4;
        if (d.y > landY) {
          if (d.layer > 0 && d.y < h && Math.random() < 0.6) splashes.push({ x: d.x, y: d.y, r: 0.5, life: 1 });
          Object.assign(d, newDrop(false));
        }
      }
      ctx.lineWidth = 0.8;
      for (let i = splashes.length - 1; i >= 0; i--) {
        const sp = splashes[i];
        ctx.globalAlpha = sp.life * 0.45;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, sp.r * 2.2, sp.r * 0.6, 0, 0, Math.PI * 2);
        ctx.stroke();
        sp.r += 0.35 * dt;
        sp.life -= 0.06 * dt;
        if (sp.life <= 0) splashes.splice(i, 1);
      }
      ctx.globalAlpha = 1;

      // Lightning: scheduled strikes + distant sheet flickers
      if (t > nextFlash) {
        strike();
        nextFlash = t + 6000 + Math.random() * 7000;
      }
      if (t > nextSheet && flash <= 0) {
        sheet = 1;
        nextSheet = t + 2500 + Math.random() * 4000;
      }
      if (sheet > 0) {
        const sx = w * (0.1 + ((t * 7) % 80) / 100);
        ctx.globalCompositeOperation = "lighter";
        glowDot(sx, -h * 0.1, w * 0.3, `rgba(160,185,255,${0.12 * sheet * (sheet > 0.6 ? 1 : 0.5)})`, "rgba(160,185,255,0)");
        ctx.globalCompositeOperation = "source-over";
        sheet -= 0.05 * dt;
      }
      if (flash > 0) {
        const f = flash > 0.75 ? 1 : flash > 0.55 ? 0.25 : flash > 0.4 ? 0.8 : flash * 0.6;
        if (bolt.length && flash > 0.3) {
          ctx.globalCompositeOperation = "lighter";
          // wide soft glow, then the hot core
          ctx.strokeStyle = `rgba(140,175,255,${0.35 * f})`;
          ctx.lineWidth = 7;
          ctx.shadowColor = "rgba(150,190,255,1)";
          ctx.shadowBlur = 25;
          strokePath(bolt[0]);
          ctx.strokeStyle = `rgba(240,245,255,${f})`;
          ctx.shadowBlur = 14;
          bolt.forEach((seg, bi) => {
            ctx.lineWidth = bi === 0 ? 2 : 0.9;
            strokePath(seg);
          });
          ctx.shadowBlur = 0;
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.fillStyle = `rgba(190,210,255,${0.18 * f})`;
        ctx.fillRect(0, 0, w, h);
        imgWrap.style.filter = `brightness(${1 + 0.9 * f}) contrast(${1 + 0.15 * f}) saturate(${1 - 0.3 * f})`;
        flash -= 0.03 * dt;
        if (flash <= 0) imgWrap.style.filter = "";
      }

      // Raindrops on the lens: stick, then slide down leaving a faint trail
      for (const ld of lens) {
        ld.stick -= dt;
        if (ld.stick <= 0) {
          ld.vy = Math.min(ld.vy + 0.05 * dt, 1.6);
          if (Math.random() < 0.01) { ld.stick = 20 + Math.random() * 60; ld.vy = 0; }
        }
        ld.y += ld.vy * dt;
        ld.trail = ld.vy > 0 ? Math.min(ld.trail + ld.vy * dt, 28) : Math.max(ld.trail - 0.3 * dt, 0);
        if (ld.trail > 0) {
          const tg = ctx.createLinearGradient(0, ld.y - ld.trail, 0, ld.y);
          tg.addColorStop(0, "rgba(200,215,240,0)");
          tg.addColorStop(1, `rgba(200,215,240,${0.12 + light * 0.2})`);
          ctx.fillStyle = tg;
          ctx.fillRect(ld.x - ld.r * 0.35, ld.y - ld.trail, ld.r * 0.7, ld.trail);
        }
        const g = ctx.createRadialGradient(ld.x - ld.r * 0.3, ld.y - ld.r * 0.35, 0, ld.x, ld.y, ld.r);
        g.addColorStop(0, `rgba(255,255,255,${0.45 + light * 0.5})`);
        g.addColorStop(0.45, "rgba(190,205,230,0.12)");
        g.addColorStop(0.85, "rgba(20,25,40,0.35)");
        g.addColorStop(1, "rgba(20,25,40,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ld.x, ld.y, ld.r, 0, Math.PI * 2);
        ctx.fill();
        if (ld.y - ld.r > h) Object.assign(ld, newLens(true), { y: -5 });
      }

      // Thunder shake on the image + canvas together
      if (shake > 0) {
        const m = shake * 3;
        shaker.style.transform = `translate(${(Math.random() - 0.5) * m}px, ${(Math.random() - 0.5) * m}px)`;
        shake -= 0.06 * dt;
        if (shake <= 0) shaker.style.transform = "";
      }
    };

    // Click / tap the banner to call a lightning strike right there
    const onPointer = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      strike([e.clientX - r.left, e.clientY - r.top]);
      nextFlash = performance.now() + 6000 + Math.random() * 6000;
    };
    root.addEventListener("pointerdown", onPointer);

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting));
    io.observe(canvas);
    const onVis = () => (tabVisible = !document.hidden);
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      root.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("visibilitychange", onVis);
      imgWrap.style.filter = "";
      shaker.style.transform = "";
      cloth?.dispose();
    };
  }, []);

  return (
    <div ref={rootRef} className="banner-cam absolute inset-0 cursor-crosshair" title="Click to strike lightning">
      <div ref={shakeRef} className="absolute inset-0">
        <div ref={imgWrapRef} className="absolute inset-0">
          <Image
            src="/assets/header-banner.jpg"
            alt="Header banner"
            fill
            priority
            sizes="(max-width: 640px) 100vw, 720px"
            className="object-cover"
          />
          {/* swaying hair / clothes; fades in over the still once WebGL is ready */}
          <canvas
            ref={clothRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full opacity-0 transition-opacity duration-500"
          />
        </div>
        <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      </div>
    </div>
  );
}
