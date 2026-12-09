// @refresh reset
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

export type BackdropAccent =
  | 'default'
  | 'buscar'
  | 'asientos'
  | 'compra'
  | 'pago'
  | 'tickets'
  | 'login'
  | 'restablecer'
  | 'panel';

const BACKDROP_ACCENTS: readonly BackdropAccent[] = [
  'default',
  'buscar',
  'asientos',
  'compra',
  'pago',
  'tickets',
  'login',
  'restablecer',
  'panel',
];

type BusPhysicsMode = 'roam' | 'grabbed' | 'thrown' | 'recovering';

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
  menacing: boolean;
}

interface SkidSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  alpha: number;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  bornAt: number;
}

interface DragSample {
  x: number;
  y: number;
  t: number;
}

interface RoamingBus {
  x: number;
  y: number;
  angle: number;
  turnRate: number;
  targetTurn: number;
  nextTurnAt: number;
  nextTokenAt: number;
  speed: number;
  baseSpeed: number;
  currentSpeed: number;
  vx: number;
  vy: number;
  omega: number;
  mode: BusPhysicsMode;
  recoverUntil: number;
  braking: boolean;
  lift: number;
  prevRearLeft: { x: number; y: number } | null;
  prevRearRight: { x: number; y: number } | null;
  bodyColor: string;
  coreRgb: string;
  trail: BusTrailPoint[];
}

const TRAIL_LIFETIME_MS = 2100;
const TOKEN_LIFETIME_MS = 2200;
const EDGE_MARGIN = 92;
const BUS_BOUNDS_MARGIN = 24;
const MIN_SAMPLE_DIST_SQ = 49; // 7px entre muestras para mantener <1ms/frame

// Constantes de física del easter egg (agarre, derrape, frenado y recuperación)
const HIT_RADIUS = 28;
const MAX_THROW_SPEED = 1750;
const DRAG_SAMPLE_WINDOW_MS = 85;
const BRAKE_DECEL = 460;
const LATERAL_GRIP = 4.6;
const LONGITUDINAL_DRAG = 1.15;
const ANGULAR_DAMP = 3.4;
const WALL_RESTITUTION = 0.58;
const BUS_RESTITUTION = 0.72;
const BUS_COLLISION_DIST = 28;
const SKID_LIFETIME_MS = 3400;
const SMOKE_LIFETIME_MS = 520;
const MAX_SKIDS = 180;
const MAX_SMOKE = 28;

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

function isOverForegroundUi(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, label, [role="button"], [role="dialog"], [contenteditable="true"], .glass-island, .bg-card',
    ),
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngleDiff(target: number, current: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

function rearWheelPositions(bus: RoamingBus) {
  const cos = Math.cos(bus.angle);
  const sin = Math.sin(bus.angle);
  const rx = -10;
  const ry = 5.2;
  return {
    left: { x: bus.x + rx * cos - -ry * sin, y: bus.y + rx * sin + -ry * cos },
    right: { x: bus.x + rx * cos - ry * sin, y: bus.y + rx * sin + ry * cos },
  };
}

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
    const buses: RoamingBus[] = FLEET_PRESETS.slice(0, busCount).map(
      (preset, idx) => ({
        x: width * preset.rx,
        y: height * preset.ry,
        angle: preset.angle,
        turnRate: preset.turn,
        targetTurn: preset.turn,
        nextTurnAt: now0 + 1000 + idx * 320,
        nextTokenAt: now0 + 600 + idx * 450,
        speed: preset.speed,
        baseSpeed: preset.speed,
        currentSpeed: preset.speed,
        vx: Math.cos(preset.angle) * preset.speed,
        vy: Math.sin(preset.angle) * preset.speed,
        omega: 0,
        mode: 'roam',
        recoverUntil: 0,
        braking: false,
        lift: 0,
        prevRearLeft: null,
        prevRearRight: null,
        bodyColor: preset.bodyColor,
        coreRgb: preset.coreRgb,
        trail: [],
      }),
    );

    const tokens: FareToken[] = [];
    const skids: SkidSegment[] = [];
    const smokePuffs: SmokePuff[] = [];

    let grabbedBus: RoamingBus | null = null;
    let activePointerId: number | null = null;
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    let dragSamples: DragSample[] = [];
    let cursorOverride = false;

    const setBodyCursor = (cursor: string) => {
      if (cursor) {
        document.body.style.cursor = cursor;
        cursorOverride = true;
      } else if (cursorOverride) {
        document.body.style.cursor = '';
        cursorOverride = false;
      }
    };

    const findBusNear = (px: number, py: number): RoamingBus | null => {
      let best: RoamingBus | null = null;
      let bestDistSq = HIT_RADIUS * HIT_RADIUS;
      for (const bus of buses) {
        const dx = bus.x - px;
        const dy = bus.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestDistSq) {
          bestDistSq = d2;
          best = bus;
        }
      }
      return best;
    };

    const pushDragSample = (x: number, y: number, t: number) => {
      dragSamples.push({ x, y, t });
      const cutoff = t - DRAG_SAMPLE_WINDOW_MS;
      while (dragSamples.length > 2 && dragSamples[0].t < cutoff) {
        dragSamples.shift();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || grabbedBus !== null) return;
      if (isOverForegroundUi(event.target)) return;

      const hit = findBusNear(event.clientX, event.clientY);
      if (!hit) return;

      event.preventDefault();
      grabbedBus = hit;
      activePointerId = event.pointerId;
      grabOffsetX = hit.x - event.clientX;
      grabOffsetY = hit.y - event.clientY;
      hit.mode = 'grabbed';
      hit.braking = false;
      hit.omega = 0;
      hit.vx = 0;
      hit.vy = 0;
      hit.prevRearLeft = null;
      hit.prevRearRight = null;
      dragSamples = [];
      pushDragSample(hit.x, hit.y, performance.now());

      if (event.pointerType === 'mouse') {
        setBodyCursor('grabbing');
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (grabbedBus && event.pointerId === activePointerId) {
        const nextX = clamp(event.clientX + grabOffsetX, 18, width - 18);
        const nextY = clamp(event.clientY + grabOffsetY, 18, height - 18);
        const dx = nextX - grabbedBus.x;
        const dy = nextY - grabbedBus.y;

        grabbedBus.x = nextX;
        grabbedBus.y = nextY;
        if (dx * dx + dy * dy > 16) {
          const targetAngle = Math.atan2(dy, dx);
          grabbedBus.angle += normalizeAngleDiff(targetAngle, grabbedBus.angle) * 0.28;
        }
        pushDragSample(nextX, nextY, performance.now());
        return;
      }

      if (event.pointerType === 'mouse') {
        const canGrab =
          !isOverForegroundUi(event.target) &&
          findBusNear(event.clientX, event.clientY) !== null;
        setBodyCursor(canGrab ? 'grab' : '');
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (grabbedBus !== null) {
        event.preventDefault();
      }
    };

    const releaseBus = (event: PointerEvent) => {
      if (!grabbedBus || event.pointerId !== activePointerId) return;

      const bus = grabbedBus;
      grabbedBus = null;
      activePointerId = null;
      if (event.pointerType === 'mouse') {
        setBodyCursor('');
      }

      const now = performance.now();
      pushDragSample(bus.x, bus.y, now);
      const oldest = dragSamples[0];
      const latest = dragSamples[dragSamples.length - 1];
      const spanSec = oldest && latest ? (latest.t - oldest.t) / 1000 : 0;

      let vx = 0;
      let vy = 0;
      if (spanSec > 0.008) {
        vx = (latest.x - oldest.x) / spanSec;
        vy = (latest.y - oldest.y) / spanSec;
      }

      const speed = Math.hypot(vx, vy);
      if (speed > MAX_THROW_SPEED) {
        const scale = MAX_THROW_SPEED / speed;
        vx *= scale;
        vy *= scale;
      }

      if (Math.hypot(vx, vy) > 90) {
        const fwdX = Math.cos(bus.angle);
        const fwdY = Math.sin(bus.angle);
        const cross = fwdX * vy - fwdY * vx;
        bus.mode = 'thrown';
        bus.vx = vx;
        bus.vy = vy;
        bus.omega = clamp(cross * 0.011, -10, 10);
        bus.braking = true;
      } else {
        bus.mode = 'recovering';
        bus.vx = 0;
        bus.vy = 0;
        bus.omega = 0;
        bus.currentSpeed = 0;
        bus.recoverUntil = now + 140;
        bus.braking = false;
      }
      dragSamples = [];
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', releaseBus);
    window.addEventListener('pointercancel', releaseBus);
    window.addEventListener('touchmove', onTouchMove, { passive: false });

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
    const stubs: FloatingStub[] = Array.from({ length: stubCount }, (_, i) => {
      const menacing = i === 0 || i === stubCount - 1;
      const isLeft = i === 0;
      return {
        x: menacing
          ? isLeft
            ? width * 0.08
            : width * 0.91
          : ((i + 0.3) / stubCount) * width,
        y: menacing
          ? isLeft
            ? height * 0.35
            : height * 0.72
          : height * (0.12 + ((i * 0.37) % 0.76)),
        vx: (Math.random() - 0.5) * 14,
        vy: -8 - Math.random() * 10,
        rot: (Math.random() - 0.5) * 0.45,
        vrot: (Math.random() - 0.5) * 0.12,
        scale: menacing ? 1.05 : 0.85 + Math.random() * 0.35,
        warm: i % 3 === 0,
        phase: Math.random() * Math.PI * 2,
        qrMask: 0b101101110 ^ ((i * 37) & 0x1ff),
        menacing,
      };
    });

    const quadPoint = (a: BoardingArc, t: number) => {
      const inv = 1 - t;
      return {
        x: inv * inv * a.x0 + 2 * inv * t * a.cx + t * t * a.x1,
        y: inv * inv * a.y0 + 2 * inv * t * a.cy + t * t * a.y1,
      };
    };

    const drawMiniBus = (bus: RoamingBus) => {
      const liftScale = 1 + bus.lift * 0.18;

      ctx.save();
      ctx.translate(bus.x, bus.y);

      if (bus.lift > 0.02) {
        ctx.save();
        ctx.translate(0, 6 * bus.lift);
        ctx.rotate(bus.angle);
        ctx.scale(liftScale, liftScale);
        ctx.fillStyle = `rgba(10, 18, 22, ${(0.28 * bus.lift).toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(-17, -6.5, 34, 13, 5);
        ctx.fill();
        ctx.restore();
      }

      ctx.rotate(bus.angle);
      ctx.scale(liftScale, liftScale);

      ctx.fillStyle = bus.bodyColor;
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

      if (bus.braking) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
        ctx.beginPath();
        ctx.arc(-16.2, -3.6, 3.6, 0, Math.PI * 2);
        ctx.arc(-16.2, 3.6, 3.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(248, 113, 113, 0.95)';
        ctx.beginPath();
        ctx.arc(-16, -3.6, 1.35, 0, Math.PI * 2);
        ctx.arc(-16, 3.6, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }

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

    const withStubTransform = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
      render: (rgb: string, alpha: number) => void,
    ) => {
      const shimmer = 0.55 + 0.45 * Math.sin(nowSec * 1.1 + s.phase);
      const alpha = (0.14 + 0.11 * shimmer) * layerOpacity;
      if (alpha <= 0.008) return;
      const rgb = s.warm ? '197, 168, 128' : '132, 169, 140';

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.scale(s.scale, s.scale);
      render(rgb, alpha);
      ctx.restore();
    };

    const drawStub = (s: FloatingStub, nowSec: number, layerOpacity: number) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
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
      });
    };

    const drawSeatIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.1;

        // Respaldo principal del asiento
        ctx.beginPath();
        ctx.roundRect(-12, -14, 24, 24, 6);
        ctx.fill();
        ctx.stroke();

        // Cabecera
        ctx.beginPath();
        ctx.roundRect(-8, -17, 16, 5, 2.5);
        ctx.fill();
        ctx.stroke();

        // Apoyabrazos laterales
        ctx.beginPath();
        ctx.roundRect(-15, -4, 3, 12, 1.5);
        ctx.roundRect(12, -4, 3, 12, 1.5);
        ctx.fill();
        ctx.stroke();

        // Cojín inferior
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-8, 4.5);
        ctx.lineTo(8, 4.5);
        ctx.stroke();
      });
    };

    const drawPanelIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.1;

        // Tarjeta de telemetría
        ctx.beginPath();
        ctx.roundRect(-21, -13, 42, 26, 5);
        ctx.fill();
        ctx.stroke();

        // Semicírculo velocímetro/radar izquierdo + aguja oscilante
        const gx = -8;
        const gy = 4;
        const gr = 7.5;
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, Math.PI, 0);
        ctx.stroke();

        const needleAngle =
          -Math.PI * 0.5 + Math.sin(nowSec * 1.4 + s.phase) * 0.65;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(
          gx + Math.cos(needleAngle) * (gr - 1.5),
          gy + Math.sin(needleAngle) * (gr - 1.5),
        );
        ctx.stroke();

        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 1.2).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(gx, gy, 1.4, 0, Math.PI * 2);
        ctx.fill();

        // Punto de estado en vivo + 3 barras de telemetría a la derecha
        ctx.beginPath();
        ctx.arc(14, -7, 1.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(5, -2);
        ctx.lineTo(15, -2);
        ctx.moveTo(5, 2.5);
        ctx.lineTo(13, 2.5);
        ctx.moveTo(5, 7);
        ctx.lineTo(16, 7);
        ctx.stroke();
      });
    };

    const drawBuscarIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;

        // Pin de origen a la izquierda
        ctx.beginPath();
        ctx.arc(-9, -6, 5.5, Math.PI, 0);
        ctx.quadraticCurveTo(-3.5, 0, -9, 7);
        ctx.quadraticCurveTo(-14.5, 0, -14.5, -6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-9, -6, 2, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.stroke();

        // Ruta punteada hacia el punto de destino
        ctx.beginPath();
        ctx.setLineDash([2.2, 2.2]);
        ctx.moveTo(-6.5, 7);
        ctx.quadraticCurveTo(2, -2, 10, 5);
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.setLineDash([]);

        // Punto de destino + pulso exterior sutil
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 1.1).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(12, 5, 2.6, 0, Math.PI * 2);
        ctx.fill();

        const pulse = 4.6 + 1.4 * Math.sin(nowSec * 1.8 + s.phase);
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.arc(12, 5, pulse, 0, Math.PI * 2);
        ctx.stroke();
      });
    };

    const drawCompraIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.1;

        // Tarjeta de pasajero
        ctx.beginPath();
        ctx.roundRect(-20, -13, 40, 26, 5);
        ctx.fill();
        ctx.stroke();

        // Silueta de pasajero a la izquierda
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(-10, -3.5, 3.6, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-10, 6.5, 5.8, Math.PI, 0);
        ctx.stroke();

        // 3 líneas de datos a la derecha
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(14, -5);
        ctx.moveTo(0, 0);
        ctx.lineTo(12, 0);
        ctx.moveTo(0, 5);
        ctx.lineTo(15, 5);
        ctx.stroke();
      });
    };

    const drawPagoIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.1;

        // Cuerpo de tarjeta
        ctx.beginPath();
        ctx.roundRect(-21, -13, 42, 26, 5);
        ctx.fill();
        ctx.stroke();

        // Banda superior
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-21, -5.5);
        ctx.lineTo(21, -5.5);
        ctx.stroke();

        // Chip EMV
        ctx.beginPath();
        ctx.roundRect(-15, -1, 8, 6, 1.5);
        ctx.fill();
        ctx.stroke();

        // Guiones numéricos inferiores
        ctx.beginPath();
        ctx.moveTo(-2, 4);
        ctx.lineTo(6, 4);
        ctx.moveTo(9, 4);
        ctx.lineTo(15, 4);
        ctx.stroke();

        // Ondas contactless arriba a la derecha
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(13, -9, 2.8, -0.6, 0.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(13, -9, 5, -0.6, 0.6);
        ctx.stroke();
      });
    };

    const drawLoginIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;

        // Arco superior del candado
        ctx.beginPath();
        ctx.moveTo(-7, -3);
        ctx.arc(0, -6, 7, Math.PI, 0);
        ctx.lineTo(7, -3);
        ctx.stroke();

        // Cuerpo del candado
        ctx.beginPath();
        ctx.roundRect(-12, -3, 24, 17, 4);
        ctx.fill();
        ctx.stroke();

        // Cerradura interior
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 1.1).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 4, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 1.05).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 6);
        ctx.lineTo(0, 9.5);
        ctx.stroke();
      });
    };

    const drawRestablecerIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;

        // Anillo de la llave
        ctx.beginPath();
        ctx.arc(-10, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-10, 0, 2.8, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
        ctx.stroke();

        // Eje y dientes de la llave
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-2.5, 0);
        ctx.lineTo(16, 0);
        ctx.moveTo(10, 0);
        ctx.lineTo(10, 5.5);
        ctx.moveTo(14.5, 0);
        ctx.lineTo(14.5, 4);
        ctx.stroke();
      });
    };

    const drawDefaultIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;

        // Aro de brújula
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Marcas cardinales
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.9).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(0, -11);
        ctx.moveTo(0, 11);
        ctx.lineTo(0, 14);
        ctx.moveTo(-14, 0);
        ctx.lineTo(-11, 0);
        ctx.moveTo(11, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();

        // Aguja romboidal con oscilación suave
        const needleRot = Math.sin(nowSec * 1.2 + s.phase) * 0.45;
        ctx.save();
        ctx.rotate(needleRot);
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(2.8, 0);
        ctx.lineTo(0, 9);
        ctx.lineTo(-2.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 1.15).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    const iconRenderers: Record<
      BackdropAccent,
      (s: FloatingStub, nowSec: number, layerOpacity: number) => void
    > = {
      default: drawDefaultIcon,
      buscar: drawBuscarIcon,
      asientos: drawSeatIcon,
      compra: drawCompraIcon,
      pago: drawPagoIcon,
      tickets: drawStub,
      login: drawLoginIcon,
      restablecer: drawRestablecerIcon,
      panel: drawPanelIcon,
    };

    const drawMenacingIcon = (
      s: FloatingStub,
      nowSec: number,
      layerOpacity: number,
    ) => {
      withStubTransform(s, nowSec, layerOpacity, (rgb, alpha) => {
        ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;

        // Katakana "ゴ" estilizado (easter egg sutil)
        ctx.beginPath();
        ctx.moveTo(-11, -3);
        ctx.lineTo(-4, -10);
        ctx.lineTo(-3, -7);
        ctx.lineTo(7, -9);
        ctx.lineTo(4, 9);
        ctx.lineTo(-12, 11);
        ctx.lineTo(-10, 6);
        ctx.lineTo(0, 5);
        ctx.lineTo(2, -3);
        ctx.lineTo(-8, -1.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Dos trazos dakuten ("゛") arriba a la derecha
        ctx.beginPath();
        ctx.moveTo(7, -11);
        ctx.lineTo(11, -15);
        ctx.lineTo(13, -13);
        ctx.lineTo(9, -9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(12, -9);
        ctx.lineTo(16, -13);
        ctx.lineTo(18, -11);
        ctx.lineTo(14, -7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    };

    const computeEdgeSteer = (bus: RoamingBus): number => {
      if (
        bus.x >= EDGE_MARGIN &&
        bus.x <= width - EDGE_MARGIN &&
        bus.y >= EDGE_MARGIN &&
        bus.y <= height - EDGE_MARGIN
      ) {
        return 0;
      }
      const toCenter = Math.atan2(height / 2 - bus.y, width / 2 - bus.x);
      return normalizeAngleDiff(toCenter, bus.angle) * 2.3;
    };

    const pushSkidSegment = (
      p0: { x: number; y: number } | null,
      p1: { x: number; y: number },
      t: number,
      alpha: number,
    ) => {
      if (!p0) return;
      if ((p1.x - p0.x) ** 2 + (p1.y - p0.y) ** 2 < 2) return;
      if (skids.length >= MAX_SKIDS) {
        skids.shift();
      }
      skids.push({ x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y, t, alpha });
    };

    const updateThrownBus = (bus: RoamingBus, dt: number, now: number) => {
      const cos = Math.cos(bus.angle);
      const sin = Math.sin(bus.angle);
      let vFwd = bus.vx * cos + bus.vy * sin;
      let vLat = -bus.vx * sin + bus.vy * cos;

      // Fricción anisotrópica de llantas: fuerte agarre lateral + frenado longitudinal
      vLat *= Math.exp(-LATERAL_GRIP * dt);
      vFwd *= Math.exp(-LONGITUDINAL_DRAG * dt);
      if (Math.abs(vFwd) > 0) {
        const drop = BRAKE_DECEL * dt;
        vFwd = Math.abs(vFwd) <= drop ? 0 : vFwd - Math.sign(vFwd) * drop;
      }

      bus.vx = vFwd * cos - vLat * sin;
      bus.vy = vFwd * sin + vLat * cos;

      const speed = Math.hypot(bus.vx, bus.vy);
      if (speed > 65) {
        const travelAngle = Math.atan2(bus.vy, bus.vx);
        const align = normalizeAngleDiff(travelAngle, bus.angle);
        bus.omega += align * 2.4 * dt;
      }
      bus.omega *= Math.exp(-ANGULAR_DAMP * dt);

      bus.x += bus.vx * dt;
      bus.y += bus.vy * dt;
      bus.angle += bus.omega * dt;

      // Rebote contra bordes de la ventana
      if (bus.x < BUS_BOUNDS_MARGIN) {
        bus.x = BUS_BOUNDS_MARGIN;
        bus.vx = Math.abs(bus.vx) * WALL_RESTITUTION;
        bus.omega += clamp(bus.vy * 0.008, -4, 4);
      } else if (bus.x > width - BUS_BOUNDS_MARGIN) {
        bus.x = width - BUS_BOUNDS_MARGIN;
        bus.vx = -Math.abs(bus.vx) * WALL_RESTITUTION;
        bus.omega += clamp(-bus.vy * 0.008, -4, 4);
      }

      if (bus.y < BUS_BOUNDS_MARGIN) {
        bus.y = BUS_BOUNDS_MARGIN;
        bus.vy = Math.abs(bus.vy) * WALL_RESTITUTION;
        bus.omega += clamp(-bus.vx * 0.008, -4, 4);
      } else if (bus.y > height - BUS_BOUNDS_MARGIN) {
        bus.y = height - BUS_BOUNDS_MARGIN;
        bus.vy = -Math.abs(bus.vy) * WALL_RESTITUTION;
        bus.omega += clamp(bus.vx * 0.008, -4, 4);
      }

      const postSpeed = Math.hypot(bus.vx, bus.vy);
      bus.braking = postSpeed > 45;

      // Huellas dobles de llanta y humo al derrapar o frenar fuerte
      const wheels = rearWheelPositions(bus);
      if (Math.abs(vLat) > 65 || postSpeed > 240) {
        const intensity = clamp(
          Math.max(Math.abs(vLat) / 260, postSpeed / 650),
          0.25,
          1,
        );
        pushSkidSegment(bus.prevRearLeft, wheels.left, now, intensity);
        pushSkidSegment(bus.prevRearRight, wheels.right, now, intensity);

        if (smokePuffs.length < MAX_SMOKE && Math.random() < 0.42) {
          const w = Math.random() > 0.5 ? wheels.left : wheels.right;
          smokePuffs.push({
            x: w.x + (Math.random() - 0.5) * 4,
            y: w.y + (Math.random() - 0.5) * 4,
            vx: -bus.vx * 0.06 + (Math.random() - 0.5) * 18,
            vy: -10 - Math.random() * 14,
            r: 3 + Math.random() * 2.5,
            bornAt: now,
          });
        }
      }
      bus.prevRearLeft = wheels.left;
      bus.prevRearRight = wheels.right;

      if (postSpeed < 34 && Math.abs(bus.omega) < 0.75) {
        bus.mode = 'recovering';
        bus.braking = false;
        bus.vx = 0;
        bus.vy = 0;
        bus.omega = 0;
        bus.currentSpeed = 0;
        bus.recoverUntil = now + 220;
        bus.prevRearLeft = null;
        bus.prevRearRight = null;
      }
    };

    const resolveBusCollisions = () => {
      const minDistSq = BUS_COLLISION_DIST * BUS_COLLISION_DIST;
      for (let i = 0; i < buses.length; i++) {
        const a = buses[i];
        if (a.mode === 'grabbed') continue;
        for (let j = i + 1; j < buses.length; j++) {
          const b = buses[j];
          if (b.mode === 'grabbed') continue;
          if (a.mode !== 'thrown' && b.mode !== 'thrown') continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq === 0 || distSq >= minDistSq) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (BUS_COLLISION_DIST - dist) * 0.5;
          a.x = clamp(a.x - nx * overlap, BUS_BOUNDS_MARGIN, width - BUS_BOUNDS_MARGIN);
          a.y = clamp(a.y - ny * overlap, BUS_BOUNDS_MARGIN, height - BUS_BOUNDS_MARGIN);
          b.x = clamp(b.x + nx * overlap, BUS_BOUNDS_MARGIN, width - BUS_BOUNDS_MARGIN);
          b.y = clamp(b.y + ny * overlap, BUS_BOUNDS_MARGIN, height - BUS_BOUNDS_MARGIN);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) continue;

          const impulse = (-(1 + BUS_RESTITUTION) * velAlongNormal) / 2;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          a.omega += clamp((Math.random() - 0.5) * 4, -6, 6);
          b.omega += clamp((Math.random() - 0.5) * 4, -6, 6);

          if (Math.hypot(a.vx, a.vy) > 65) a.mode = 'thrown';
          if (Math.hypot(b.vx, b.vy) > 65) b.mode = 'thrown';
        }
      }
    };

    const opacities: Record<BackdropAccent, number> = {
      default: 0,
      buscar: 0,
      asientos: 0,
      compra: 0,
      pago: 0,
      tickets: 0,
      login: 0,
      restablecer: 0,
      panel: 0,
    };
    opacities[accentRef.current] = 1;
    let arcsOpacity = 1;
    let lastTime = now0;
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const nowSec = now / 1000;
      const mode = accentRef.current;

      const fadeStep = Math.min(1, dt * 4);
      for (const key of BACKDROP_ACCENTS) {
        opacities[key] += ((mode === key ? 1 : 0) - opacities[key]) * fadeStep;
      }
      arcsOpacity += (1 - arcsOpacity) * fadeStep;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Capas temáticas persistentes en todas las vistas secundarias: siluetas flotantes + arcos de estrellitas
      if (arcsOpacity > 0.01) {
        for (const s of stubs) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.rot += s.vrot * dt;

          if (s.y < -36) {
            s.y = height + 36;
            s.x = s.menacing
              ? Math.random() > 0.5
                ? width * (0.04 + Math.random() * 0.13)
                : width * (0.83 + Math.random() * 0.13)
              : width * (0.06 + Math.random() * 0.88);
          }
          if (s.x < -50) s.x = width + 50;
          if (s.x > width + 50) s.x = -50;

          if (s.menacing) {
            drawMenacingIcon(s, nowSec, arcsOpacity);
          } else {
            for (const key of BACKDROP_ACCENTS) {
              if (opacities[key] > 0.01) {
                iconRenderers[key](s, nowSec, opacities[key]);
              }
            }
          }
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
          const arcAlpha = fadeIn * fadeOut * arcsOpacity;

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
              const segFade = (s / steps) ** 2 * fadeOut * arcsOpacity;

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
            ctx.fillStyle = `rgba(${rgb}, ${(0.82 * fadeOut * arcsOpacity).toFixed(3)})`;
            ctx.fill();
          }

          if (a.progress >= 0.96) {
            const rProg = Math.min(1, (a.progress - 0.96) / 0.42);
            const radius = 4 + rProg * 22;
            const rAlpha = (1 - rProg) * 0.42 * arcsOpacity;
            ctx.beginPath();
            ctx.arc(a.x1, a.y1, radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb}, ${rAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        }
      }

      // Marcas de derrape en el asfalto
      for (let i = skids.length - 1; i >= 0; i--) {
        const skid = skids[i];
        const age = now - skid.t;
        if (age >= SKID_LIFETIME_MS) {
          skids.splice(i, 1);
          continue;
        }
        const fade = (1 - age / SKID_LIFETIME_MS) * skid.alpha;
        ctx.beginPath();
        ctx.moveTo(skid.x0, skid.y0);
        ctx.lineTo(skid.x1, skid.y1);
        ctx.strokeStyle = `rgba(26, 36, 40, ${(0.28 * fade).toFixed(3)})`;
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }

      // Flota constante de mini-buses TRANS-P con estelas efímeras y físicas de agarre
      const trailCutoff = now - TRAIL_LIFETIME_MS;
      for (const bus of buses) {
        const targetLift = bus.mode === 'grabbed' ? 1 : 0;
        bus.lift += (targetLift - bus.lift) * Math.min(1, dt * 14);

        if (bus.mode === 'grabbed') {
          while (bus.trail.length > 0 && bus.trail[0].t < trailCutoff) {
            bus.trail.shift();
          }
        } else if (bus.mode === 'thrown') {
          updateThrownBus(bus, dt, now);
        } else if (bus.mode === 'recovering') {
          if (now >= bus.recoverUntil) {
            if (now >= bus.nextTurnAt) {
              bus.targetTurn = (Math.random() - 0.5) * 1.25;
              bus.nextTurnAt = now + 1100 + Math.random() * 1400;
            }
            const edgeSteer = computeEdgeSteer(bus);
            bus.turnRate +=
              (bus.targetTurn + edgeSteer - bus.turnRate) * Math.min(1, dt * 3);
            bus.angle += bus.turnRate * dt;
            bus.currentSpeed +=
              (bus.baseSpeed - bus.currentSpeed) * Math.min(1, dt * 2.8);
            bus.vx = Math.cos(bus.angle) * bus.currentSpeed;
            bus.vy = Math.sin(bus.angle) * bus.currentSpeed;
            bus.x = clamp(
              bus.x + bus.vx * dt,
              BUS_BOUNDS_MARGIN,
              width - BUS_BOUNDS_MARGIN,
            );
            bus.y = clamp(
              bus.y + bus.vy * dt,
              BUS_BOUNDS_MARGIN,
              height - BUS_BOUNDS_MARGIN,
            );
            if (bus.currentSpeed >= bus.baseSpeed * 0.92) {
              bus.speed = bus.baseSpeed;
              bus.currentSpeed = bus.baseSpeed;
              bus.mode = 'roam';
            }
          }
        } else {
          if (now >= bus.nextTurnAt) {
            bus.targetTurn = (Math.random() - 0.5) * 1.25;
            bus.nextTurnAt = now + 1100 + Math.random() * 1400;
          }

          const edgeSteer = computeEdgeSteer(bus);
          bus.turnRate +=
            (bus.targetTurn + edgeSteer - bus.turnRate) * Math.min(1, dt * 3);
          bus.angle += bus.turnRate * dt;
          bus.vx = Math.cos(bus.angle) * bus.speed;
          bus.vy = Math.sin(bus.angle) * bus.speed;
          bus.x = clamp(
            bus.x + bus.vx * dt,
            BUS_BOUNDS_MARGIN,
            width - BUS_BOUNDS_MARGIN,
          );
          bus.y = clamp(
            bus.y + bus.vy * dt,
            BUS_BOUNDS_MARGIN,
            height - BUS_BOUNDS_MARGIN,
          );
        }

        const tailX = bus.x - Math.cos(bus.angle) * 16;
        const tailY = bus.y - Math.sin(bus.angle) * 16;

        if (bus.mode !== 'grabbed') {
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

          if (
            bus.mode === 'roam' &&
            mode === 'pago' &&
            now >= bus.nextTokenAt &&
            tokens.length < 14
          ) {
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

      resolveBusCollisions();

      for (let i = smokePuffs.length - 1; i >= 0; i--) {
        const puff = smokePuffs[i];
        const age = now - puff.bornAt;
        if (age >= SMOKE_LIFETIME_MS) {
          smokePuffs.splice(i, 1);
          continue;
        }
        const p = age / SMOKE_LIFETIME_MS;
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;
        const radius = puff.r + p * 7;
        const alpha = (1 - p) * 0.24;
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(202, 210, 197, ${alpha.toFixed(3)})`;
        ctx.fill();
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
        drawMiniBus(bus);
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
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', releaseBus);
      window.removeEventListener('pointercancel', releaseBus);
      window.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      setBodyCursor('');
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
