import { type RefObject, useCallback, useEffect, useRef } from 'react';
import {
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';

function buildTrailPath(w: number, h: number): string {
  const x = (ratio: number) => Math.round(w * ratio);
  const y = (ratio: number) => Math.round(h * ratio);
  return [
    `M ${x(0.14)} ${y(0.008)}`,
    `C ${x(0.48)} ${y(0.06)}, ${x(0.9)} ${y(0.08)}, ${x(0.86)} ${y(0.18)}`,
    `C ${x(0.82)} ${y(0.28)}, ${x(0.1)} ${y(0.31)}, ${x(0.15)} ${y(0.42)}`,
    `C ${x(0.2)} ${y(0.53)}, ${x(0.88)} ${y(0.56)}, ${x(0.84)} ${y(0.68)}`,
    `C ${x(0.8)} ${y(0.79)}, ${x(0.16)} ${y(0.83)}, ${x(0.22)} ${y(0.91)}`,
    `C ${x(0.28)} ${y(0.97)}, ${x(0.72)} ${y(0.985)}, ${x(0.78)} ${y(0.996)}`,
  ].join(' ');
}

const STATIC_FALLBACK_PATH = buildTrailPath(1440, 4200);

interface ScrollBusTrailProps {
  containerRef: RefObject<HTMLDivElement | null>;
}

export function ScrollBusTrail({ containerRef }: ScrollBusTrailProps) {
  const shouldReduceMotion = useReducedMotion();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const ribbonPathRef = useRef<SVGPathElement | null>(null);
  const corePathRef = useRef<SVGPathElement | null>(null);
  const busGroupRef = useRef<SVGGElement | null>(null);
  const totalLenRef = useRef(0);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 75%', 'end end'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 130,
    damping: 26,
    restDelta: 0.0005,
    skipInitialAnimation: true,
  });

  const syncTrailAndBus = useCallback(
    (progress: number) => {
      if (shouldReduceMotion) return;
      const ribbonEl = ribbonPathRef.current;
      const coreEl = corePathRef.current;
      const busGroupEl = busGroupRef.current;
      const totalLen = totalLenRef.current;
      if (!ribbonEl || !coreEl || !busGroupEl || totalLen <= 0) return;

      const clamped = Math.max(0, Math.min(1, progress));
      const len = clamped * totalLen;

      // Posición y tangente exactas en el mismo sistema de coordenadas del viewBox SVG
      const pt = ribbonEl.getPointAtLength(len);
      const d1 = Math.max(0, len - 2.5);
      const d2 = Math.min(totalLen, len + 2.5);
      const p1 = ribbonEl.getPointAtLength(d1);
      const p2 = ribbonEl.getPointAtLength(d2);
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x) * (180 / Math.PI);

      busGroupEl.setAttribute(
        'transform',
        `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}) rotate(${angle.toFixed(2)})`,
      );
      busGroupEl.style.opacity = clamped > 0.003 ? '1' : '0';

      // El bus mide 38u centrado en (0,0) -> cola en x = -19, frente en x = +19.
      // La estela termina justo en la cola (-18) para nacer detrás del bus sin adelantarlo.
      const ribbonDrawn = Math.max(0, len - 17);
      const coreDrawn = Math.max(0, len - 19);
      const gap = totalLen + 60;

      ribbonEl.style.strokeDasharray = `${ribbonDrawn.toFixed(2)} ${gap.toFixed(2)}`;
      ribbonEl.style.strokeDashoffset = '0';

      coreEl.style.strokeDasharray = `${coreDrawn.toFixed(2)} ${gap.toFixed(2)}`;
      coreEl.style.strokeDashoffset = '0';
    },
    [shouldReduceMotion],
  );

  useEffect(() => {
    if (shouldReduceMotion) return;
    const wrap = wrapRef.current;
    const svg = svgRef.current;
    const ribbonEl = ribbonPathRef.current;
    const coreEl = corePathRef.current;
    if (!wrap || !svg || !ribbonEl || !coreEl) return;

    const rebuildGeometry = () => {
      const w = Math.max(320, wrap.clientWidth);
      const h = Math.max(800, wrap.clientHeight);
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

      const d = buildTrailPath(w, h);
      ribbonEl.setAttribute('d', d);
      coreEl.setAttribute('d', d);

      totalLenRef.current = ribbonEl.getTotalLength();
      syncTrailAndBus(smoothProgress.get());
    };

    rebuildGeometry();
    const observer = new ResizeObserver(rebuildGeometry);
    observer.observe(wrap);

    return () => {
      observer.disconnect();
    };
  }, [shouldReduceMotion, smoothProgress, syncTrailAndBus]);

  useMotionValueEvent(smoothProgress, 'change', (latest) => {
    syncTrailAndBus(latest);
  });

  if (shouldReduceMotion) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-15"
      >
        <svg
          viewBox="0 0 1440 4200"
          preserveAspectRatio="none"
          className="h-full w-full"
        >
          <path
            d={STATIC_FALLBACK_PATH}
            fill="none"
            stroke="#84A98C"
            strokeOpacity={0.28}
            strokeWidth={18}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={STATIC_FALLBACK_PATH}
            fill="none"
            stroke="#52796F"
            strokeOpacity={0.45}
            strokeWidth={2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      <svg ref={svgRef} className="h-full w-full">
        {/* Cinta orgánica salvia sincronizada con len */}
        <path
          ref={ribbonPathRef}
          fill="none"
          stroke="#84A98C"
          strokeOpacity={0.2}
          strokeWidth={18}
          strokeLinecap="round"
        />
        {/* Línea guía central exacta detrás del bus */}
        <path
          ref={corePathRef}
          fill="none"
          stroke="#52796F"
          strokeOpacity={0.45}
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        {/* Bus renderizado dentro del mismo <svg> y sistema de coordenadas */}
        <g
          ref={busGroupRef}
          style={{ opacity: 0 }}
          className="text-primary dark:text-secondary"
        >
          <rect
            x="-19"
            y="-7"
            width="38"
            height="14"
            rx="5.5"
            fill="currentColor"
            stroke="#CAD2C5"
            strokeOpacity="0.65"
            strokeWidth="1.1"
          />
          <path
            d="M8.5 -5.5H12.5C14.1 -5.5 15.4 -4.2 15.4 -2.6V2.6C15.4 4.2 14.1 5.5 12.5 5.5H8.5V-5.5Z"
            fill="#2F3E46"
            fillOpacity="0.88"
          />
          <line
            x1="-12"
            y1="-3"
            x2="4"
            y2="-3"
            stroke="#CAD2C5"
            strokeOpacity="0.55"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <line
            x1="-12"
            y1="3"
            x2="4"
            y2="3"
            stroke="#CAD2C5"
            strokeOpacity="0.55"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <circle cx="16.8" cy="-3.5" r="1.1" fill="#FFFFFF" fillOpacity="0.95" />
          <circle cx="16.8" cy="3.5" r="1.1" fill="#FFFFFF" fillOpacity="0.95" />
        </g>
      </svg>
    </div>
  );
}
