export interface RefractOptions {
  strength?: number;
  bezel?: number;
  dispersion?: number;
}

export interface RefractHandle {
  update: (next: RefractOptions) => void;
  destroy: () => void;
}

export const refractionSupported =
  typeof navigator !== 'undefined' &&
  'userAgentData' in navigator &&
  typeof CSS !== 'undefined' &&
  CSS.supports('backdrop-filter', 'blur(1px)');

const NS = 'http://www.w3.org/2000/svg';
let defs: SVGDefsElement | null = null;
let uid = 0;

function svgDefs(): SVGDefsElement {
  if (defs) return defs;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.style.pointerEvents = 'none';
  defs = document.createElementNS(NS, 'defs');
  svg.appendChild(defs);
  document.body.appendChild(svg);
  return defs;
}

function el(name: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

export function computeLensPixels(
  w: number,
  h: number,
  radius: number,
  bezel: number,
): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  const hx = w / 2;
  const hy = h / 2;
  const r = Math.min(radius, hx, hy);

  const sdf = (x: number, y: number): number => {
    const qx = Math.abs(x - hx) - (hx - r);
    const qy = Math.abs(y - hy) - (hy - r);
    return (
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
      Math.min(Math.max(qx, qy), 0) -
      r
    );
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const depth = -sdf(cx, cy);
      let red = 128;
      let green = 128;
      if (depth > 0 && depth < bezel) {
        const gx = sdf(cx + 1, cy) - sdf(cx - 1, cy);
        const gy = sdf(cx, cy + 1) - sdf(cx, cy - 1);
        const len = Math.hypot(gx, gy) || 1;
        const t = 1 - depth / bezel;
        const m = 1 - Math.sqrt(1 - t * t);
        red = Math.max(0, Math.min(255, Math.round(128 - (gx / len) * m * 127)));
        green = Math.max(0, Math.min(255, Math.round(128 - (gy / len) * m * 127)));
      }
      const i = (y * w + x) * 4;
      px[i] = red;
      px[i + 1] = green;
      px[i + 2] = 128;
      px[i + 3] = 255;
    }
  }

  return px;
}

export function lensMap(
  w: number,
  h: number,
  radius: number,
  bezel: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(w, h);
  img.data.set(computeLensPixels(w, h, radius, bezel));
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function buildFilter(
  filter: SVGFilterElement,
  w: number,
  h: number,
  map: string,
  strength: number,
  dispersion: number,
): void {
  filter.replaceChildren();
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h })) {
    filter.setAttribute(k, String(v));
  }
  filter.appendChild(
    el('feImage', {
      href: map,
      x: 0,
      y: 0,
      width: w,
      height: h,
      preserveAspectRatio: 'none',
      result: 'raw',
    }),
  );
  filter.appendChild(
    el('feGaussianBlur', {
      in: 'raw',
      stdDeviation: 1.2,
      edgeMode: 'duplicate',
      result: 'map',
    }),
  );

  const shift = (scale: number, result: string) =>
    el('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'map',
      scale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result,
    });

  if (!dispersion) {
    filter.appendChild(shift(strength, 'out'));
    return;
  }

  const channels: readonly [string, string][] = [
    ['r', '1 0 0 0 0'],
    ['g', '0 1 0 0 0'],
    ['b', '0 0 1 0 0'],
  ];

  channels.forEach(([c, row], i) => {
    filter.appendChild(shift(strength * (1 + dispersion * i), `d${c}`));
    const rows = channels
      .map(([k]) => (k === c ? row : '0 0 0 0 0'))
      .join(' ');
    filter.appendChild(
      el('feColorMatrix', {
        in: `d${c}`,
        type: 'matrix',
        values: `${rows} 0 0 0 1 0`,
        result: c,
      }),
    );
  });

  filter.appendChild(
    el('feComposite', {
      in: 'r',
      in2: 'g',
      operator: 'arithmetic',
      k2: 1,
      k3: 1,
      result: 'rg',
    }),
  );
  filter.appendChild(
    el('feComposite', {
      in: 'rg',
      in2: 'b',
      operator: 'arithmetic',
      k2: 1,
      k3: 1,
    }),
  );
}

// shortcut: displacement map uses outer pill SDF rather than re-rasterizing the animated notch per frame, upgrade if static notch refraction is ever needed
export function refract(
  target: HTMLElement,
  options: RefractOptions = {},
): RefractHandle {
  if (!refractionSupported) {
    return { update() {}, destroy() {} };
  }

  const id = `liquid-glass-${++uid}`;
  const filter = el('filter', {
    id,
    filterUnits: 'userSpaceOnUse',
    primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  }) as SVGFilterElement;
  svgDefs().appendChild(filter);

  let opts: Required<RefractOptions> = {
    strength: 60,
    bezel: 22,
    dispersion: 0,
    ...options,
  };
  let key = '';
  let mapKey = '';
  let map = '';

  const draw = () => {
    const w = Math.round(target.offsetWidth);
    const h = Math.round(target.offsetHeight);
    if (!w || !h) return;

    const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
    const next = `${w}x${h}r${radius}b${opts.bezel}s${opts.strength}d${opts.dispersion}`;
    if (next === key) return;
    key = next;

    if (!opts.strength) {
      target.classList.remove('is-refracting');
      return;
    }

    const nextMap = `${w}x${h}r${radius}b${opts.bezel}`;
    if (nextMap !== mapKey) {
      mapKey = nextMap;
      map = lensMap(w, h, radius, opts.bezel);
    }
    if (!map) return;

    buildFilter(filter, w, h, map, opts.strength, opts.dispersion);
    target.style.setProperty('--lg-refract', `url(#${id})`);
    target.classList.add('is-refracting');
  };

  const ro = new ResizeObserver(draw);
  ro.observe(target);
  draw();

  return {
    update(next) {
      opts = { ...opts, ...next };
      draw();
    },
    destroy() {
      ro.disconnect();
      filter.remove();
      target.classList.remove('is-refracting');
      target.style.removeProperty('--lg-refract');
    },
  };
}
