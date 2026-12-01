import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

export type BackdropAccent = 'default' | 'pago' | 'tickets';

interface BusTrailPoint {
  x: number;
  y: number;
  t: number;
}

interface FareToken {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bornAt: number;
  kind: 'coin' | 'ticket';
  rot: number;
}

interface BoardingArc {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  progress: number;
  speed: number;
  warm: boolean;
}

interface FloatingStub {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  scale: number;
  warm: boolean;
  phase: number;
  qrMask: number;
}

const TRAIL_LIFETIME_MS = 2100;
const TOKEN_LIFETIME_MS = 2200;
const EDGE_MARGIN = 92;
const MIN_SAMPLE_DIST_SQ = 49; // 7px entre muestras para mantener <1ms/frame

const FLEET_PRESETS = [
  {
    rx: 0.14,
    ry: 0.22,
    angle: 0.28,
    turn: 0.18,
    speed: 78,
    bodyColor: '#52796F',
    coreRgb: '82, 121, 111',
  },
  {
    rx: 0.86,
    ry: 0.78,
    angle: Math.PI + 0.35,
    turn: -0.22,
    speed: 68,
    bodyColor: '#9B7240',
    coreRgb: '197, 168, 128',
  },
  {
    rx: 0.82,
    ry: 0.2,
    angle: Math.PI - 0.45,
    turn: 0.24,
    speed: 72,
    bodyColor: '#84A98C',
    coreRgb: '132, 169, 140',
  },
  {
    rx: 0.18,
    ry: 0.84,
    angle: -0.42,
    turn: -0.19,
    speed: 64,
    bodyColor: '#354F52',
    coreRgb: '82, 121, 111',
  },
  {
    rx: 0.52,
    ry: 0.14,
    angle: 1.15,
    turn: 0.21,
    speed: 82,
    bodyColor: '#C5A880',
    coreRgb: '197, 168, 128',
  },
] as const;

interface RoamingBusBackdropProps {
  accent?: BackdropAccent;
}

export function RoamingBusBackdrop({
  accent = 'default',
}: RoamingBusBackdropProps) {
  const reduceMotion = Boolean(useReducedMotion());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentRef = useRef<BackdropAccent>(accent);
  useEffect(() => {
    accentRef.current = accent;
  }, [accent]);

  useEffect(() => {
    if (reduceMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const now0 = performance.now();
    const busCount = width < 768 ? 3 : FLEET_PRESETS.length;
    const buses = FLEET_PRESETS.slice(0, busCount).map((preset, idx) => ({
      x: width * preset.rx,
      y: height * preset.ry,
      angle: preset.angle as number,
      turnRate: preset.turn as number,
      targetTurn: preset.turn as number,
      nextTurnAt: now0 + 1000 + idx * 320,
      nextTokenAt: now0 + 600 + idx * 450,
      speed: preset.speed,
      bodyColor: preset.bodyColor,
      coreRgb: preset.coreRgb,
      trail: [] as BusTrailPoint[],
    }));

    const tokens: FareToken[] = [];

    const spawnArc = (initialProgress = 0): BoardingArc => {
      const fromLeft = Math.random() > 0.5;
      const x0 = fromLeft
        ? width * (0.04 + Math.random() * 0.22)
        : width * (0.74 + Math.random() * 0.22);
      const x1 = fromLeft
        ? width * (0.72 + Math.random() * 0.24)
        : width * (0.04 + Math.random() * 0.24);
      const y0 = height * (0.12 + Math.random() * 0.76);
      const y1 = height * (0.12 + Math.random() * 0.76);
      const midX = (x0 + x1) / 2;
      const curveLift =
        (Math.random() > 0.5 ? -1 : 1) * (70 + Math.random() * 110);
      return {
        x0,
        y0,
        cx: midX + (Math.random() - 0.5) * 90,
        cy: (y0 + y1) / 2 + curveLift,
        x1,
        y1,
        progress: initialProgress,
        speed: 0.16 + Math.random() * 0.08,
        warm: Math.random() > 0.5,
      };
    };

    const arcCount = width < 768 ? 3 : 4;
    const arcs: BoardingArc[] = Array.from({ length: arcCount }, (_, i) =>
      spawnArc((i / arcCount) * 0.9),
    );

    const stubCount = width < 768 ? 5 : 8;
    const stubs: FloatingStub[] = Array.from({ length: stubCount }, (_, i) => ({
      x: ((i + 0.3) / stubCount) * width,
      y: height * (0.12 + ((i * 0.37) % 0.76)),
      vx: (Math.random() - 0.5) * 14,
      vy: -8 - Math.random() * 10,
      rot: (Math.random() - 0.5) * 0.45,
      vrot: (Math.random() - 0.5) * 0.12,
      scale: 0.85 + Math.random() * 0.35,
      warm: i % 3 === 0,
      phase: Math.random() * Math.PI * 2,
      qrMask: 0b101101110 ^ ((i * 37) & 0x1ff),
    }));

    const quadPoint = (a: BoardingArc, t: number) => {
      const inv = 1 - t;
      return {
        x: inv * inv * a.x0 + 2 * inv * t * a.cx + t * t * a.x1,
        y: inv * inv * a.y0 + 2 * inv * t * a.cy + t * t * a.y1,
      };
    };

    const drawMiniBus = (
      x: number,
      y: number,
      angle: number,
      bodyColor: string,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = 'rgba(202, 210, 197, 0.72)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-17, -6.5, 34, 13, 5);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(202, 210, 197, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-11, -2.6);
      ctx.lineTo(3, -2.6);
      ctx.moveTo(-11, 2.6);
      ctx.lineTo(3, 2.6);
      ctx.stroke();

      ctx.fillStyle = 'rgba(47, 62, 70, 0.88)';
      ctx.beginPath();
      ctx.roundRect(7, -5, 6.5, 10, [0, 3, 3, 0]);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.arc(15, -3.2, 1.05, 0, Math.PI * 2);
      ctx.arc(15, 3.2, 1.05, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawFareToken = (token: FareToken, age: number) => {
      const p = age / TOKEN_LIFETIME_MS;
      const alpha = Math.sin(p * Math.PI) * 0.34;
      if (alpha <= 0.01) return;

      ctx.save();
      ctx.translate(token.x, token.y);
      ctx.rotate(token.rot);

      if (token.kind === 'coin') {
        ctx.strokeStyle = `rgba(197, 168, 128, ${alpha.toFixed(3)})`;
        ctx.fillStyle = `rgba(197, 168, 128, ${(alpha * 0.25).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = `rgba(197, 168, 128, ${(alpha * 1.35).toFixed(3)})`;
        ctx.font = '600 10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 0, 0.5);
      } else {
        ctx.strokeStyle = `rgba(132, 169, 140, ${alpha.toFixed(3)})`;
        ctx.fillStyle = `rgba(132, 169, 140, ${(alpha * 0.2).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-10, -6, 20, 12, 2.5);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.setLineDash([2, 2]);
        ctx.moveTo(3, -5);
        ctx.lineTo(3, 5);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    };

    const drawStub = (s: FloatingStub, nowSec: number, layerOpacity: number) => {
      const shimmer = 0.55 + 0.45 * Math.sin(nowSec * 1.1 + s.phase);
      const alpha = (0.14 + 0.11 * shimmer) * layerOpacity;
      if (alpha <= 0.008) return;
      const rgb = s.warm ? '197, 168, 128' : '132, 169, 140';

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.scale(s.scale, s.scale);

      const w = 46;
      const h = 24;
      const r = 5;
      const notch = 3.5;

      ctx.beginPath();
      ctx.moveTo(-w / 2 + r, -h / 2);
      ctx.lineTo(w / 2 - r, -h / 2);
      ctx.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      ctx.lineTo(w / 2, -notch);
      ctx.arc(w / 2, 0, notch, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(w / 2, h / 2 - r);
      ctx.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      ctx.lineTo(-w / 2 + r, h / 2);
      ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      ctx.lineTo(-w / 2, notch);
      ctx.arc(-w / 2, 0, notch, Math.PI / 2, -Math.PI / 2, true);
      ctx.lineTo(-w / 2, -h / 2 + r);
      ctx.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      ctx.closePath();

      ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
      ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([2.2, 2.2]);
      ctx.moveTo(6, -h / 2 + 3);
      ctx.lineTo(6, h / 2 - 3);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 7, -4);
      ctx.lineTo(-1, -4);
      ctx.moveTo(-w / 2 + 7, 2);
      ctx.lineTo(-6, 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(${rgb}, ${(alpha * 1.15).toFixed(3)})`;
      for (let cell = 0; cell < 9; cell++) {
        if ((s.qrMask >> cell) & 1) {
          const cx = 10 + (cell % 3) * 3.2;
          const cy = -4.5 + Math.floor(cell / 3) * 3.2;
          ctx.fillRect(cx, cy, 2.2, 2.2);
        }
      }

      ctx.restore();
    };

    let ticketsLayerOpacity = accentRef.current === 'tickets' ? 1 : 0;
    let lastTime = now0;
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const nowSec = now / 1000;
      const mode = accentRef.current;

      const targetTicketsOpacity = mode === 'tickets' ? 1 : 0;
      ticketsLayerOpacity +=
        (targetTicketsOpacity - ticketsLayerOpacity) * Math.min(1, dt * 4);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Capa temática de Mis tiquetes: talones QR flotantes + arcos de embarque
      if (ticketsLayerOpacity > 0.01) {
        for (const s of stubs) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.rot += s.vrot * dt;

          if (s.y < -36) {
            s.y = height + 36;
            s.x = width * (0.06 + Math.random() * 0.88);
          }
          if (s.x < -50) s.x = width + 50;
          if (s.x > width + 50) s.x = -50;

          drawStub(s, nowSec, ticketsLayerOpacity);
        }

        for (let i = 0; i < arcs.length; i++) {
          const a = arcs[i];
          a.progress += a.speed * dt;
          if (a.progress >= 1.38) {
            arcs[i] = spawnArc(0);
            continue;
          }

          const rgb = a.warm ? '197, 168, 128' : '132, 169, 140';
          const fadeOut =
            a.progress > 1 ? Math.max(0, 1 - (a.progress - 1) / 0.38) : 1;
          const fadeIn = Math.min(1, a.progress / 0.14);
          const arcAlpha = fadeIn * fadeOut * ticketsLayerOpacity;

          ctx.beginPath();
          ctx.setLineDash([4, 7]);
          ctx.moveTo(a.x0, a.y0);
          ctx.quadraticCurveTo(a.cx, a.cy, a.x1, a.y1);
          ctx.strokeStyle = `rgba(${rgb}, ${(0.13 * arcAlpha).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.setLineDash([]);

          for (const [px, py] of [
            [a.x0, a.y0],
            [a.x1, a.y1],
          ]) {
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${rgb}, ${(0.4 * arcAlpha).toFixed(3)})`;
            ctx.fill();
          }

          const headT = Math.min(1, a.progress);
          const tailT = Math.max(0, headT - 0.24);
          if (a.progress <= 1.05 && headT > tailT) {
            const steps = 12;
            for (let s = 1; s <= steps; s++) {
              const t0 = tailT + ((s - 1) / steps) * (headT - tailT);
              const t1 = tailT + (s / steps) * (headT - tailT);
              const p0 = quadPoint(a, t0);
              const p1 = quadPoint(a, t1);
              const segFade = (s / steps) ** 2 * fadeOut * ticketsLayerOpacity;

              ctx.beginPath();
              ctx.moveTo(p0.x, p0.y);
              ctx.lineTo(p1.x, p1.y);
              ctx.strokeStyle = `rgba(${rgb}, ${(0.56 * segFade).toFixed(3)})`;
              ctx.lineWidth = 1 + 2.2 * segFade;
              ctx.stroke();
            }

            const head = quadPoint(a, headT);
            ctx.beginPath();
            ctx.arc(head.x, head.y, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${rgb}, ${(0.82 * fadeOut * ticketsLayerOpacity).toFixed(3)})`;
            ctx.fill();
          }

          if (a.progress >= 0.96) {
            const rProg = Math.min(1, (a.progress - 0.96) / 0.42);
            const radius = 4 + rProg * 22;
            const rAlpha = (1 - rProg) * 0.42 * ticketsLayerOpacity;
            ctx.beginPath();
            ctx.arc(a.x1, a.y1, radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb}, ${rAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        }
      }

      // Flota constante de mini-buses TRANS-P con estelas efímeras en todas las vistas
      const trailCutoff = now - TRAIL_LIFETIME_MS;
      for (const bus of buses) {
        if (now >= bus.nextTurnAt) {
          bus.targetTurn = (Math.random() - 0.5) * 1.25;
          bus.nextTurnAt = now + 1100 + Math.random() * 1400;
        }

        let edgeSteer = 0;
        if (
          bus.x < EDGE_MARGIN ||
          bus.x > width - EDGE_MARGIN ||
          bus.y < EDGE_MARGIN ||
          bus.y > height - EDGE_MARGIN
        ) {
          const toCenter = Math.atan2(height / 2 - bus.y, width / 2 - bus.x);
          const diff = Math.atan2(
            Math.sin(toCenter - bus.angle),
            Math.cos(toCenter - bus.angle),
          );
          edgeSteer = diff * 2.3;
        }

        bus.turnRate +=
          (bus.targetTurn + edgeSteer - bus.turnRate) * Math.min(1, dt * 3);
        bus.angle += bus.turnRate * dt;
        bus.x = Math.max(
          24,
          Math.min(width - 24, bus.x + Math.cos(bus.angle) * bus.speed * dt),
        );
        bus.y = Math.max(
          24,
          Math.min(height - 24, bus.y + Math.sin(bus.angle) * bus.speed * dt),
        );

        const tailX = bus.x - Math.cos(bus.angle) * 16;
        const tailY = bus.y - Math.sin(bus.angle) * 16;
        const last = bus.trail[bus.trail.length - 1];
        if (
          !last ||
          (tailX - last.x) ** 2 + (tailY - last.y) ** 2 >= MIN_SAMPLE_DIST_SQ
        ) {
          bus.trail.push({ x: tailX, y: tailY, t: now });
        }
        while (bus.trail.length > 0 && bus.trail[0].t < trailCutoff) {
          bus.trail.shift();
        }

        if (mode === 'pago' && now >= bus.nextTokenAt && tokens.length < 14) {
          bus.nextTokenAt = now + 1150 + Math.random() * 850;
          tokens.push({
            x: tailX + (Math.random() - 0.5) * 14,
            y: tailY + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 8,
            vy: -12 - Math.random() * 8,
            bornAt: now,
            kind: Math.random() > 0.45 ? 'coin' : 'ticket',
            rot: (Math.random() - 0.5) * 0.35,
          });
        }

        for (let i = 1; i < bus.trail.length; i++) {
          const p0 = bus.trail[i - 1];
          const p1 = bus.trail[i];
          const life = Math.max(0, 1 - (now - p1.t) / TRAIL_LIFETIME_MS);
          const fade = life * life;
          if (fade <= 0.006) continue;

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(132, 169, 140, ${(0.16 * fade).toFixed(3)})`;
          ctx.lineWidth = 3 + 11 * fade;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(${bus.coreRgb}, ${(0.42 * fade).toFixed(3)})`;
          ctx.lineWidth = 1 + 1.3 * fade;
          ctx.stroke();
        }
      }

      for (let i = tokens.length - 1; i >= 0; i--) {
        const token = tokens[i];
        const age = now - token.bornAt;
        if (age >= TOKEN_LIFETIME_MS) {
          tokens.splice(i, 1);
          continue;
        }
        token.x += token.vx * dt;
        token.y += token.vy * dt;
        drawFareToken(token, age);
      }

      for (const bus of buses) {
        drawMiniBus(bus.x, bus.y, bus.angle, bus.bodyColor);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (rafId === 0) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [reduceMotion]);

  if (reduceMotion) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
