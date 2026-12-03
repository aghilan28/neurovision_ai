/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';

interface CorticalChannel {
  id: string;
  // Normalized brain-local coordinates (-1..1 around brain center)
  nodeX: number;
  nodeY: number;
  // Normalized vertical slot relative to brain scale S
  trackYOffset: number;
  baseFreq: number;
  harmonicFreq: number;
  betaFreq: number;
  phase: number;
  ampScale: number;
  burstPeriod: number;
  burstOffset: number;
  strokeColor: string;
  glowColor: string;
}

const CORTICAL_CHANNELS: CorticalChannel[] = [
  {
    id: 'Fp1-F3',
    nodeX: -0.24,
    nodeY: -0.54,
    trackYOffset: -0.57,
    baseFreq: 0.082,
    harmonicFreq: 0.165,
    betaFreq: 0.32,
    phase: 0.3,
    ampScale: 0.9,
    burstPeriod: 230,
    burstOffset: 25,
    strokeColor: '#BAE6FD',
    glowColor: 'rgba(56, 189, 248, 0.35)',
  },
  {
    id: 'F3-C3',
    nodeX: 0.16,
    nodeY: -0.47,
    trackYOffset: -0.39,
    baseFreq: 0.095,
    harmonicFreq: 0.19,
    betaFreq: 0.36,
    phase: 1.5,
    ampScale: 1.05,
    burstPeriod: 195,
    burstOffset: 85,
    strokeColor: '#93C5FD',
    glowColor: 'rgba(96, 165, 250, 0.38)',
  },
  {
    id: 'C3-P3',
    nodeX: 0.54,
    nodeY: -0.34,
    trackYOffset: -0.21,
    baseFreq: 0.076,
    harmonicFreq: 0.152,
    betaFreq: 0.29,
    phase: 2.6,
    ampScale: 1.15,
    burstPeriod: 185,
    burstOffset: 135,
    strokeColor: '#E0F2FE',
    glowColor: 'rgba(125, 211, 252, 0.42)',
  },
  {
    id: 'P3-O1',
    nodeX: 0.80,
    nodeY: -0.14,
    trackYOffset: -0.03,
    baseFreq: 0.104,
    harmonicFreq: 0.205,
    betaFreq: 0.38,
    phase: 3.4,
    ampScale: 1.24,
    burstPeriod: 170,
    burstOffset: 50,
    strokeColor: '#7DD3FC',
    glowColor: 'rgba(56, 189, 248, 0.45)',
  },
  {
    id: 'Fp2-F4',
    nodeX: 0.86,
    nodeY: 0.08,
    trackYOffset: 0.15,
    baseFreq: 0.086,
    harmonicFreq: 0.172,
    betaFreq: 0.33,
    phase: 4.3,
    ampScale: 1.18,
    burstPeriod: 205,
    burstOffset: 160,
    strokeColor: '#E0F2FE',
    glowColor: 'rgba(125, 211, 252, 0.40)',
  },
  {
    id: 'F4-T4',
    nodeX: 0.44,
    nodeY: 0.21,
    trackYOffset: 0.33,
    baseFreq: 0.092,
    harmonicFreq: 0.184,
    betaFreq: 0.35,
    phase: 5.1,
    ampScale: 1.02,
    burstPeriod: 220,
    burstOffset: 105,
    strokeColor: '#93C5FD',
    glowColor: 'rgba(96, 165, 250, 0.36)',
  },
  {
    id: 'T6-O2',
    nodeX: 0.56,
    nodeY: 0.42,
    trackYOffset: 0.51,
    baseFreq: 0.074,
    harmonicFreq: 0.148,
    betaFreq: 0.28,
    phase: 1.0,
    ampScale: 0.92,
    burstPeriod: 245,
    burstOffset: 40,
    strokeColor: '#BAE6FD',
    glowColor: 'rgba(56, 189, 248, 0.32)',
  },
];

// Geometric architectural facets inside the lateral cortical silhouette
const CORTICAL_MESH_VERTICES: Array<[number, number]> = [
  [-0.88, 0.05],  // 0: frontal pole
  [-0.74, -0.34], // 1: sup frontal ant
  [-0.44, -0.58], // 2: sup frontal post
  [-0.08, -0.66], // 3: central crown
  [0.28, -0.64],  // 4: parietal sup
  [0.62, -0.48],  // 5: parieto-occipital
  [0.88, -0.18],  // 6: occipital upper
  [0.88, 0.12],   // 7: occipital lower
  [0.52, 0.24],   // 8: temporal-occipital
  [0.14, 0.34],   // 9: inf temporal post
  [-0.22, 0.36],  // 10: inf temporal ant
  [-0.48, 0.22],  // 11: temporal pole
  [-0.64, 0.16],  // 12: orbital frontal
  [-0.44, -0.16], // 13: mid frontal
  [-0.12, -0.24], // 14: central mid
  [0.24, -0.24],  // 15: parietal mid
  [0.56, -0.14],  // 16: occip mid
  [-0.14, 0.06],  // 17: sylvian mid
  [0.24, 0.04],   // 18: sylvian post
];

const CORTICAL_MESH_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 0],
  [0, 13], [1, 13], [2, 13], [2, 14], [3, 14], [4, 15], [5, 15], [5, 16], [6, 16], [7, 16],
  [13, 14], [14, 15], [15, 16],
  [13, 12], [13, 17], [14, 17], [15, 18], [16, 18], [17, 18],
  [11, 17], [10, 17], [9, 18], [8, 18], [7, 18], [12, 17],
];

const CORTICAL_FACET_TRIANGLES: Array<[number, number, number, string]> = [
  [1, 2, 13, 'rgba(37, 99, 235, 0.18)'],
  [2, 3, 14, 'rgba(59, 130, 246, 0.24)'],
  [3, 4, 15, 'rgba(96, 165, 250, 0.20)'],
  [4, 5, 15, 'rgba(30, 64, 175, 0.24)'],
  [5, 6, 16, 'rgba(56, 189, 248, 0.18)'],
  [13, 14, 17, 'rgba(37, 99, 235, 0.22)'],
  [14, 15, 18, 'rgba(96, 165, 250, 0.26)'],
  [15, 16, 18, 'rgba(30, 58, 138, 0.28)'],
  [10, 17, 18, 'rgba(37, 99, 235, 0.20)'],
  [9, 10, 18, 'rgba(29, 78, 216, 0.22)'],
  [7, 8, 18, 'rgba(56, 189, 248, 0.16)'],
];

// Internal axonal pathways carrying impulses out toward cortical nodes
const INTERNAL_PATHWAYS: Array<{ points: Array<[number, number]>; channelIdx: number }> = [
  { points: [[-0.58, 0.04], [-0.46, -0.28], [-0.24, -0.54]], channelIdx: 0 },
  { points: [[-0.24, 0.02], [-0.06, -0.26], [0.16, -0.47]], channelIdx: 1 },
  { points: [[0.04, 0.02], [0.28, -0.18], [0.54, -0.34]], channelIdx: 2 },
  { points: [[0.22, 0.0], [0.52, -0.08], [0.80, -0.14]], channelIdx: 3 },
  { points: [[0.28, 0.08], [0.58, 0.08], [0.86, 0.08]], channelIdx: 4 },
  { points: [[-0.12, 0.14], [0.18, 0.20], [0.44, 0.21]], channelIdx: 5 },
  { points: [[0.14, 0.26], [0.36, 0.36], [0.56, 0.42]], channelIdx: 6 },
];

function traceBrainCortexPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number
) {
  const px = (x: number) => cx + x * s;
  const py = (y: number) => cy + y * s;

  ctx.beginPath();
  // Frontal pole moving clockwise around top crown to occipital pole
  ctx.moveTo(px(-0.92), py(0.06));
  ctx.bezierCurveTo(px(-0.96), py(-0.22), px(-0.80), py(-0.48), px(-0.50), py(-0.63));
  ctx.bezierCurveTo(px(-0.26), py(-0.74), px(0.08), py(-0.75), px(0.36), py(-0.68));
  ctx.bezierCurveTo(px(0.66), py(-0.60), px(0.90), py(-0.36), px(0.95), py(-0.08));
  ctx.bezierCurveTo(px(0.98), py(0.10), px(0.88), py(0.26), px(0.68), py(0.28));
  // Occipital-temporal notch & inferior temporal lobe
  ctx.bezierCurveTo(px(0.50), py(0.29), px(0.32), py(0.36), px(0.08), py(0.41));
  ctx.bezierCurveTo(px(-0.18), py(0.44), px(-0.42), py(0.38), px(-0.52), py(0.23));
  // Orbital frontal underside back to frontal pole
  ctx.bezierCurveTo(px(-0.68), py(0.26), px(-0.88), py(0.22), px(-0.92), py(0.06));
  ctx.closePath();
}

function traceCerebellumPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number
) {
  const px = (x: number) => cx + x * s;
  const py = (y: number) => cy + y * s;

  ctx.beginPath();
  ctx.moveTo(px(0.20), py(0.34));
  ctx.bezierCurveTo(px(0.44), py(0.26), px(0.74), py(0.28), px(0.76), py(0.46));
  ctx.bezierCurveTo(px(0.76), py(0.62), px(0.54), py(0.68), px(0.30), py(0.63));
  ctx.bezierCurveTo(px(0.16), py(0.60), px(0.12), py(0.44), px(0.20), py(0.34));
  ctx.closePath();
}

function traceBrainstemPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number
) {
  const px = (x: number) => cx + x * s;
  const py = (y: number) => cy + y * s;

  ctx.beginPath();
  ctx.moveTo(px(-0.04), py(0.36));
  ctx.bezierCurveTo(px(-0.02), py(0.52), px(0.04), py(0.68), px(0.12), py(0.84));
  ctx.lineTo(px(0.24), py(0.82));
  ctx.bezierCurveTo(px(0.22), py(0.66), px(0.22), py(0.50), px(0.24), py(0.34));
  ctx.closePath();
}

function evalQuadratic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  t: number
): [number, number] {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

function evalCubic(
  x0: number,
  y0: number,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x3: number,
  y3: number,
  t: number
): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * x0 + 3 * uu * t * cx1 + 3 * u * tt * cx2 + ttt * x3,
    uuu * y0 + 3 * uu * t * cy1 + 3 * u * tt * cy2 + ttt * y3,
  ];
}

export const HeroBrainTelemetry: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;

    let width = container.clientWidth || 640;
    let height = container.clientHeight || 360;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const updateSize = () => {
      width = Math.max(container.clientWidth, 1);
      height = Math.max(container.clientHeight, 1);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateSize();
    const resizeObserver = new ResizeObserver(() => {
      updateSize();
      if (prefersReducedMotion) drawFrame(0);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTimestamp = performance.now();
    let elapsedSec = 0;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        cancelAnimationFrame(rafId);
        drawFrame(elapsedSec);
      } else {
        lastTimestamp = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    motionQuery.addEventListener('change', handleMotionChange);

    function evaluateChannelWave(ch: CorticalChannel, samplePos: number): number {
      const alpha = Math.sin(samplePos * ch.baseFreq + ch.phase) * 0.45;
      const theta = Math.sin(samplePos * (ch.baseFreq * 0.52) + ch.phase * 1.35) * 0.30;
      const beta = Math.sin(samplePos * ch.betaFreq + ch.phase * 2.15) * 0.16;
      const sharp = Math.sin(samplePos * ch.harmonicFreq + ch.phase * 0.75) * 0.24;

      const wrapped =
        ((samplePos + ch.burstOffset) % ch.burstPeriod + ch.burstPeriod) % ch.burstPeriod;
      const dist = (wrapped - ch.burstPeriod * 0.46) / 26;
      const envelope = 0.48 + 0.92 * Math.exp(-(dist * dist));

      return (alpha + theta + beta + sharp) * envelope;
    }

    function drawFrame(timeSec: number) {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Unified clinical deep-sapphire backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#04142E');
      bgGrad.addColorStop(0.45, '#071F47');
      bgGrad.addColorStop(1, '#041229');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Brain geometry anchor (left-of-center so signals stream rightward seamlessly)
      const brainCx = width * 0.265;
      const brainCy = height * 0.50;
      const s = Math.min(width * 0.195, height * 0.46);
      const px = (x: number) => brainCx + x * s;
      const py = (y: number) => brainCy + y * s;

      // Telemetry track horizontal boundaries
      const waveStartX = brainCx + s * 1.18;
      const waveEndX = width * 0.965;
      const speedPxPerSec = 58;
      const travelPx = timeSec * speedPxPerSec;

      // 2. Subtle precision clinical grid across the entire canvas
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.055)';
      ctx.lineWidth = 1;
      const gridStep = Math.max(Math.min(width, height) / 10, 26);
      for (let gx = gridStep; gx < width; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = gridStep; gy < height; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      // 3. Soft atmospheric radial aura behind the brain silhouette
      const auraGrad = ctx.createRadialGradient(
        brainCx,
        brainCy,
        s * 0.15,
        brainCx,
        brainCy,
        s * 1.45
      );
      auraGrad.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
      auraGrad.addColorStop(0.55, 'rgba(29, 78, 216, 0.08)');
      auraGrad.addColorStop(1, 'rgba(4, 18, 41, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(brainCx, brainCy, s * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // 4. Brainstem & Cerebellum (sculpted dark anodized navy + delicate folia lines)
      traceBrainstemPath(ctx, brainCx, brainCy, s);
      const stemGrad = ctx.createLinearGradient(px(-0.04), py(0.36), px(0.24), py(0.84));
      stemGrad.addColorStop(0, '#0D2B5E');
      stemGrad.addColorStop(1, '#071B3E');
      ctx.fillStyle = stemGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      traceCerebellumPath(ctx, brainCx, brainCy, s);
      const cereGrad = ctx.createLinearGradient(px(0.18), py(0.30), px(0.75), py(0.65));
      cereGrad.addColorStop(0, '#0E316A');
      cereGrad.addColorStop(1, '#071D42');
      ctx.fillStyle = cereGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.36)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Delicate cerebellum folia striations clipped cleanly
      ctx.save();
      traceCerebellumPath(ctx, brainCx, brainCy, s);
      ctx.clip();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.18)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const fy = 0.36 + i * 0.048;
        ctx.beginPath();
        ctx.moveTo(px(0.14), py(fy));
        ctx.quadraticCurveTo(px(0.46), py(fy + 0.04), px(0.78), py(fy - 0.01));
        ctx.stroke();
      }
      ctx.restore();

      // 5. Main Cerebral Cortex Silhouette + Architectural Facet Mesh
      traceBrainCortexPath(ctx, brainCx, brainCy, s);
      const cortexGrad = ctx.createLinearGradient(px(-0.9), py(-0.7), px(0.9), py(0.4));
      cortexGrad.addColorStop(0, '#0B2858');
      cortexGrad.addColorStop(0.45, '#103777');
      cortexGrad.addColorStop(1, '#081D42');
      ctx.fillStyle = cortexGrad;
      ctx.fill();

      ctx.save();
      traceBrainCortexPath(ctx, brainCx, brainCy, s);
      ctx.clip();

      // Faceted architectural geometric shading triangles
      for (const [i0, i1, i2, fill] of CORTICAL_FACET_TRIANGLES) {
        const v0 = CORTICAL_MESH_VERTICES[i0];
        const v1 = CORTICAL_MESH_VERTICES[i1];
        const v2 = CORTICAL_MESH_VERTICES[i2];
        ctx.beginPath();
        ctx.moveTo(px(v0[0]), py(v0[1]));
        ctx.lineTo(px(v1[0]), py(v1[1]));
        ctx.lineTo(px(v2[0]), py(v2[1]));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }

      // Precision wireframe facet lines
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 0.95;
      for (const [a, b] of CORTICAL_MESH_EDGES) {
        const va = CORTICAL_MESH_VERTICES[a];
        const vb = CORTICAL_MESH_VERTICES[b];
        ctx.beginPath();
        ctx.moveTo(px(va[0]), py(va[1]));
        ctx.lineTo(px(vb[0]), py(vb[1]));
        ctx.stroke();
      }

      // Anatomical Sulci (Sylvian fissure, Central sulcus, Frontal/Parietal folds)
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1.45;
      ctx.lineCap = 'round';
      // Sylvian fissure
      ctx.beginPath();
      ctx.moveTo(px(-0.50), py(0.20));
      ctx.bezierCurveTo(px(-0.22), py(0.10), px(0.10), py(0.02), px(0.36), py(-0.10));
      ctx.stroke();
      // Central sulcus
      ctx.beginPath();
      ctx.moveTo(px(0.05), py(-0.72));
      ctx.bezierCurveTo(px(-0.02), py(-0.46), px(-0.10), py(-0.24), px(-0.14), py(-0.04));
      ctx.stroke();
      // Superior frontal & parieto-occipital sulci
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.26)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(px(-0.72), py(-0.20));
      ctx.quadraticCurveTo(px(-0.44), py(-0.34), px(-0.18), py(-0.44));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px(0.48), py(-0.56));
      ctx.quadraticCurveTo(px(0.56), py(-0.32), px(0.62), py(-0.12));
      ctx.stroke();

      // Dynamic internal axonal impulse packets traveling toward cortical nodes
      for (const pathway of INTERNAL_PATHWAYS) {
        const ch = CORTICAL_CHANNELS[pathway.channelIdx];
        const [p0, p1, p2] = pathway.points;
        ctx.beginPath();
        ctx.moveTo(px(p0[0]), py(p0[1]));
        ctx.quadraticCurveTo(px(p1[0]), py(p1[1]), px(p2[0]), py(p2[1]));
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.20)';
        ctx.lineWidth = 1.15;
        ctx.stroke();

        // Moving luminous signal pulse along internal axon path
        const pulseT = ((timeSec * 0.55 + ch.phase * 0.16) % 1 + 1) % 1;
        const [impX, impY] = evalQuadratic(p0, p1, p2, pulseT);
        const pulseAlpha = Math.sin(pulseT * Math.PI);
        const impGrad = ctx.createRadialGradient(
          px(impX),
          py(impY),
          0,
          px(impX),
          py(impY),
          9
        );
        impGrad.addColorStop(0, `rgba(224, 242, 254, ${0.85 * pulseAlpha})`);
        impGrad.addColorStop(0.45, `rgba(56, 189, 248, ${0.45 * pulseAlpha})`);
        impGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = impGrad;
        ctx.beginPath();
        ctx.arc(px(impX), py(impY), 9, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Outer crisp architectural cortex rim edge
      traceBrainCortexPath(ctx, brainCx, brainCy, s);
      const rimGrad = ctx.createLinearGradient(px(-0.9), py(-0.7), px(0.9), py(0.3));
      rimGrad.addColorStop(0, 'rgba(186, 230, 253, 0.72)');
      rimGrad.addColorStop(0.5, 'rgba(96, 165, 250, 0.52)');
      rimGrad.addColorStop(1, 'rgba(56, 189, 248, 0.65)');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // 6. Emanating Signal Leads + Live Multi-Channel EEG Waves Coming Directly from the Brain
      const maxWaveAmp = Math.max(height * 0.032, 9);

      for (let idx = 0; idx < CORTICAL_CHANNELS.length; idx++) {
        const ch = CORTICAL_CHANNELS[idx];
        const nx = px(ch.nodeX);
        const ny = py(ch.nodeY);
        const trackY = brainCy + ch.trackYOffset * s;

        // Instantaneous excitation at the brain origin (drives node glow & lead pulse)
        const originVal = evaluateChannelWave(ch, -travelPx);
        const excitation = Math.min(1, Math.abs(originVal) / 1.15);

        // Smooth cubic-Bezier diagnostic lead connecting cortical node directly to wave start
        const spanX = Math.max(waveStartX - nx, 24);
        const c1x = nx + spanX * 0.45;
        const c1y = ny;
        const c2x = nx + spanX * 0.55;
        const c2y = trackY;

        // Faint horizontal reference baseline across telemetry field
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.09)';
        ctx.lineWidth = 0.8;
        ctx.moveTo(waveStartX, trackY);
        ctx.lineTo(waveEndX, trackY);
        ctx.stroke();

        // Curved fiber lead from brain node -> wave track start (with subtle wave carry near end)
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        const leadSteps = 28;
        for (let step = 1; step <= leadSteps; step++) {
          const t = step / leadSteps;
          const [lx, ly] = evalCubic(nx, ny, c1x, c1y, c2x, c2y, waveStartX, trackY, t);
          // Smoothly transition into the live wave ripple during final 28% of lead
          const rippleBlend = t > 0.72 ? ((t - 0.72) / 0.28) * ((t - 0.72) / 0.28) : 0;
          const waveOffset =
            rippleBlend *
            evaluateChannelWave(ch, lx - waveStartX - travelPx) *
            maxWaveAmp *
            ch.ampScale *
            0.35;
          ctx.lineTo(lx, ly + waveOffset);
        }
        const leadGrad = ctx.createLinearGradient(nx, ny, waveStartX, trackY);
        leadGrad.addColorStop(0, `rgba(186, 230, 253, ${0.42 + excitation * 0.35})`);
        leadGrad.addColorStop(1, ch.strokeColor);
        ctx.strokeStyle = leadGrad;
        ctx.lineWidth = 1.15;
        ctx.stroke();

        // Traveling signal packet along the lead into the waveform stream
        const leadPulseT = ((timeSec * 0.72 + ch.phase * 0.22) % 1 + 1) % 1;
        const [ptX, ptY] = evalCubic(nx, ny, c1x, c1y, c2x, c2y, waveStartX, trackY, leadPulseT);
        const ptAlpha = Math.sin(leadPulseT * Math.PI);
        ctx.fillStyle = `rgba(224, 242, 254, ${0.85 * ptAlpha})`;
        ctx.beginPath();
        ctx.arc(ptX, ptY, 2.0, 0, Math.PI * 2);
        ctx.fill();

        // Live EEG waveform streaming rightward from waveStartX -> waveEndX
        const computeWaveY = (x: number): number => {
          const relX = x - waveStartX;
          const samplePos = relX - travelPx;
          // Smooth ramp from lead transition (0.35 at relX=0 -> 1.0 by 28px)
          const rampIn = 0.35 + 0.65 * Math.min(1, relX / 28);
          const fadeOut = Math.min(1, Math.max(0, (waveEndX - x) / (width * 0.03)));
          const amp = maxWaveAmp * ch.ampScale * rampIn * fadeOut;
          return trackY + evaluateChannelWave(ch, samplePos) * amp;
        };

        // Soft ambient trace glow
        ctx.beginPath();
        ctx.strokeStyle = ch.glowColor;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const stepPx = 1.5;
        for (let x = waveStartX; x <= waveEndX; x += stepPx) {
          const wy = computeWaveY(x);
          if (x === waveStartX) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();

        // Crisp primary diagnostic EEG trace
        const traceGrad = ctx.createLinearGradient(waveStartX, 0, waveEndX, 0);
        traceGrad.addColorStop(0, ch.strokeColor);
        traceGrad.addColorStop(0.86, ch.strokeColor);
        traceGrad.addColorStop(1, 'rgba(147, 197, 253, 0.12)');
        ctx.beginPath();
        ctx.strokeStyle = traceGrad;
        ctx.lineWidth = 1.45;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let x = waveStartX; x <= waveEndX; x += stepPx) {
          const wy = computeWaveY(x);
          if (x === waveStartX) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();

        // Cortical Electrode Node (precision dual-ring anchor reacting to wave excitation)
        const haloGrad = ctx.createRadialGradient(nx, ny, 0, nx, ny, 10 + excitation * 5);
        haloGrad.addColorStop(0, `rgba(125, 211, 252, ${0.45 + excitation * 0.35})`);
        haloGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = haloGrad;
        ctx.beginPath();
        ctx.arc(nx, ny, 10 + excitation * 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(nx, ny, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#071F47';
        ctx.fill();
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.68 + excitation * 0.32})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(nx, ny, 1.9, 0, Math.PI * 2);
        ctx.fillStyle = '#E0F2FE';
        ctx.fill();
      }
    }

    function tick(now: number) {
      const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
      lastTimestamp = now;
      elapsedSec += dt;
      drawFrame(elapsedSec);
      rafId = requestAnimationFrame(tick);
    }

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      lastTimestamp = performance.now();
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label="Interactive cortical architectural mesh with real-time multi-channel EEG waveforms originating from cerebral nodes"
      className="relative rounded-[14px] overflow-hidden bg-[#04142E] border border-white/10 aspect-[16/9] select-none"
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full pointer-events-none"
      />
    </div>
  );
};
