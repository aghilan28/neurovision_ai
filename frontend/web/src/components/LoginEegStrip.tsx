/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';

interface TraceSpec {
  yRatio: number;
  baseFreq: number;
  harmonicFreq: number;
  betaFreq: number;
  phase: number;
  ampScale: number;
  burstPeriod: number;
  burstOffset: number;
  stroke: string;
  glow: string;
  lineWidth: number;
}

const TRACES: TraceSpec[] = [
  {
    yRatio: 0.24,
    baseFreq: 0.068,
    harmonicFreq: 0.135,
    betaFreq: 0.27,
    phase: 0.4,
    ampScale: 0.85,
    burstPeriod: 220,
    burstOffset: 40,
    stroke: 'rgba(125, 211, 252, 0.72)',
    glow: 'rgba(56, 189, 248, 0.22)',
    lineWidth: 1.35,
  },
  {
    yRatio: 0.5,
    baseFreq: 0.082,
    harmonicFreq: 0.164,
    betaFreq: 0.31,
    phase: 1.9,
    ampScale: 1.15,
    burstPeriod: 185,
    burstOffset: 115,
    stroke: 'rgba(224, 242, 254, 0.92)',
    glow: 'rgba(125, 211, 252, 0.32)',
    lineWidth: 1.65,
  },
  {
    yRatio: 0.76,
    baseFreq: 0.074,
    harmonicFreq: 0.148,
    betaFreq: 0.29,
    phase: 3.3,
    ampScale: 0.92,
    burstPeriod: 240,
    burstOffset: 75,
    stroke: 'rgba(147, 197, 253, 0.68)',
    glow: 'rgba(59, 130, 246, 0.22)',
    lineWidth: 1.35,
  },
];

export const LoginEegStrip: React.FC = () => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;

    let width = wrapper.clientWidth || 320;
    let height = wrapper.clientHeight || 96;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const updateSize = () => {
      width = Math.max(wrapper.clientWidth, 1);
      height = Math.max(wrapper.clientHeight, 1);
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
    resizeObserver.observe(wrapper);

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedSec = 0;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        cancelAnimationFrame(rafId);
        drawFrame(elapsedSec);
      } else {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    motionQuery.addEventListener('change', handleMotionChange);

    function sampleSignal(trace: TraceSpec, samplePos: number): number {
      const alpha = Math.sin(samplePos * trace.baseFreq + trace.phase) * 0.45;
      const theta = Math.sin(samplePos * (trace.baseFreq * 0.52) + trace.phase * 1.4) * 0.28;
      const beta = Math.sin(samplePos * trace.betaFreq + trace.phase * 2.1) * 0.16;
      const harmonic = Math.sin(samplePos * trace.harmonicFreq + trace.phase * 0.7) * 0.22;

      const wrapped =
        ((samplePos + trace.burstOffset) % trace.burstPeriod + trace.burstPeriod) %
        trace.burstPeriod;
      const dist = (wrapped - trace.burstPeriod * 0.48) / 24;
      const burstEnvelope = 0.44 + 0.96 * Math.exp(-(dist * dist));

      return (alpha + theta + beta + harmonic) * burstEnvelope;
    }

    function drawFrame(timeSec: number) {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const travelPx = timeSec * 48;
      const maxAmp = Math.max(height * 0.135, 10);

      for (const trace of TRACES) {
        const baseY = height * trace.yRatio;

        // Subtle baseline guide
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.10)';
        ctx.lineWidth = 0.75;
        ctx.moveTo(0, baseY);
        ctx.lineTo(width, baseY);
        ctx.stroke();

        const computeY = (x: number): number => {
          const edgeFadeLeft = Math.min(1, x / (width * 0.08));
          const edgeFadeRight = Math.min(1, (width - x) / (width * 0.08));
          const amp = maxAmp * trace.ampScale * edgeFadeLeft * edgeFadeRight;
          return baseY + sampleSignal(trace, x - travelPx) * amp;
        };

        // Soft ambient glow
        ctx.beginPath();
        ctx.strokeStyle = trace.glow;
        ctx.lineWidth = trace.lineWidth * 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let x = 0; x <= width; x += 1.5) {
          const y = computeY(x);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Crisp foreground signal trace with horizontal edge fade
        const lineGrad = ctx.createLinearGradient(0, 0, width, 0);
        lineGrad.addColorStop(0, 'rgba(186, 230, 253, 0.08)');
        lineGrad.addColorStop(0.12, trace.stroke);
        lineGrad.addColorStop(0.88, trace.stroke);
        lineGrad.addColorStop(1, 'rgba(186, 230, 253, 0.08)');

        ctx.beginPath();
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = trace.lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let x = 0; x <= width; x += 1.5) {
          const y = computeY(x);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    function tick(now: number) {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      elapsedSec += dt;
      drawFrame(elapsedSec);
      rafId = requestAnimationFrame(tick);
    }

    if (prefersReducedMotion) {
      drawFrame(0);
    } else {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="w-full h-[96px]" aria-hidden="true">
      <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />
    </div>
  );
};
