import logoViajandoYaInline from '@/assets/logo-viajando-ya.png?inline';
import { formatDuration, formatTimeShort } from '@/lib/date';

export interface PrintableTicketData {
  idTiquete: number;
  idCompra: number;
  codigoQr: string;
  estado: 'ACTIVO' | 'ABORDADO' | 'CANCELADO';
  origen: string;
  destino: string;
  fechaSalida: string;
  duracionMin: number;
  silla: string;
  placaBus: string;
  claseServicio: string;
  pasajero: string;
  documento: string;
  anden: string;
  precio: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Genera una matriz visual QR determinística (21x21) a partir del código del tiquete.
function buildQrSvg(code: string): string {
  const size = 21;
  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= size - 7;
    const inBottomLeft = r >= size - 7 && c < 7;
    return inTopLeft || inTopRight || inBottomLeft;
  };

  const finderCell = (lr: number, lc: number) => {
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    return lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
  };

  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let filled: boolean;
      if (isFinder(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        filled = finderCell(lr, lc);
      } else if (
        (r === 7 && (c < 8 || c >= size - 8)) ||
        (c === 7 && (r < 8 || r >= size - 8)) ||
        (r === size - 8 && c < 8) ||
        (c === size - 8 && r < 8)
      ) {
        filled = false;
      } else {
        hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
        filled = (hash >>> 28) % 2 === 0;
      }

      if (filled) {
        rects.push(`<rect x="${c + 1}" y="${r + 1}" width="1" height="1" />`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 2} ${size + 2}" width="116" height="116" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#FFFFFF"/><g fill="#1E292E">${rects.join('')}</g></svg>`;
}

const ESTADO_PRINT: Record<
  PrintableTicketData['estado'],
  { label: string; bg: string; fg: string; border: string }
> = {
  ACTIVO: {
    label: 'ACTIVO',
    bg: '#ECFDF5',
    fg: '#065F46',
    border: '#10B981',
  },
  ABORDADO: {
    label: 'ABORDADO',
    bg: '#F0F9FF',
    fg: '#075985',
    border: '#0EA5E9',
  },
  CANCELADO: {
    label: 'CANCELADO',
    bg: '#FFF1F2',
    fg: '#9F1239',
    border: '#E11D48',
  },
};

export function buildTicketInvoiceHtml(
  tiquete: PrintableTicketData,
  logoUrl: string,
): string {
  const estado = ESTADO_PRINT[tiquete.estado];
  const startMs = new Date(tiquete.fechaSalida).getTime();
  const llegada = Number.isNaN(startMs)
    ? '--:--'
    : formatTimeShort(new Date(startMs + tiquete.duracionMin * 60_000).toISOString());
  const fechaTexto = Number.isNaN(startMs)
    ? '—'
    : new Date(startMs).toLocaleDateString('es-CO', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
  const emitido = new Date().toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const precioCop = `$${tiquete.precio.toLocaleString('es-CO')} COP`;
  const qrSvg = buildQrSvg(tiquete.codigoQr);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Factura ${escapeHtml(tiquete.codigoQr)} — Viajando ya</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      color: #2F3E46;
      background: #FFFFFF;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 720px;
      margin: 0 auto;
      border: 1px solid #D5DDD2;
      border-radius: 22px;
      overflow: hidden;
      background: #FFFFFF;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .header {
      background: linear-gradient(135deg, #2F3E46 0%, #354F52 60%, #52796F 100%);
      color: #FFFFFF;
      padding: 24px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand-mark {
      width: 46px;
      height: 46px;
      border-radius: 14px;
      background: #CAD2C5;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 7px;
      flex-shrink: 0;
    }
    .brand-mark img { width: 100%; height: 100%; object-fit: contain; }
    .brand-name { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    .brand-sub { font-size: 11px; color: #CAD2C5; margin-top: 2px; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #CAD2C5; }
    .doc-num { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; margin-top: 3px; }
    .status-pill {
      display: inline-block;
      margin-top: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      background: ${estado.bg};
      color: ${estado.fg};
      border: 1px solid ${estado.border};
    }
    .body { padding: 24px 28px; display: flex; flex-direction: column; gap: 20px; }
    .route-box {
      background: #F4F7F4;
      border: 1px solid #D5DDD2;
      border-radius: 16px;
      padding: 18px 22px;
    }
    .route-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: #52796F;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      margin-bottom: 12px;
    }
    .route-grid {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 16px;
    }
    .time { font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; color: #2F3E46; line-height: 1.1; }
    .city { font-size: 14px; font-weight: 600; color: #354F52; margin-top: 4px; }
    .route-mid { text-align: center; font-size: 11px; color: #52796F; font-variant-numeric: tabular-nums; }
    .route-line { width: 120px; height: 2px; background: linear-gradient(90deg, #84A98C, #52796F); margin: 6px auto 0; border-radius: 2px; }
    .right { text-align: right; }
    .info-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
    }
    .info-cell {
      border: 1px solid #E3E8E1;
      border-radius: 12px;
      padding: 10px 12px;
    }
    .info-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #64747A; }
    .info-val { font-size: 13px; font-weight: 600; color: #2F3E46; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .invoice-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .invoice-table th {
      text-align: left;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64747A;
      padding: 8px 0;
      border-bottom: 1px solid #D5DDD2;
    }
    .invoice-table td {
      padding: 11px 0;
      border-bottom: 1px solid #EDF1EC;
      font-variant-numeric: tabular-nums;
    }
    .invoice-table .num { text-align: right; }
    .total-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding-top: 12px;
    }
    .total-label { font-size: 13px; font-weight: 600; color: #354F52; }
    .total-amount { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; color: #2F3E46; }
    .tear {
      border-top: 2px dashed #C7D1C4;
      margin: 0 28px;
    }
    .boarding {
      padding: 20px 28px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      background: #FAFBF9;
    }
    .boarding-info { display: flex; flex-direction: column; gap: 6px; }
    .boarding-eyebrow { font-size: 10px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: #9B7240; }
    .boarding-code { font-size: 18px; font-weight: 700; letter-spacing: 0.12em; font-variant-numeric: tabular-nums; color: #2F3E46; }
    .boarding-note { font-size: 12px; color: #52636A; max-width: 380px; line-height: 1.45; }
    .qr-box {
      padding: 8px;
      border: 1px solid #D5DDD2;
      border-radius: 14px;
      background: #FFFFFF;
      flex-shrink: 0;
    }
    .footer {
      padding: 12px 28px;
      background: #F4F7F4;
      border-top: 1px solid #E3E8E1;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #64747A;
      font-variant-numeric: tabular-nums;
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="header">
      <div class="brand">
        <div class="brand-mark">
          <img src="${escapeHtml(logoUrl)}" alt="Viajando ya" />
        </div>
        <div>
          <div class="brand-name">Viajando ya</div>
          <div class="brand-sub">Transporte Boutique Intermunicipal · NIT 901.482.110-4</div>
        </div>
      </div>
      <div class="doc-meta">
        <div class="doc-title">Factura &amp; Pase de Abordaje</div>
        <div class="doc-num">FAC-${tiquete.idCompra}</div>
        <span class="status-pill">${estado.label}</span>
      </div>
    </header>

    <section class="body">
      <div class="route-box">
        <div class="route-top">
          <span>${escapeHtml(fechaTexto)}</span>
          <span>${escapeHtml(tiquete.claseServicio)} · ${escapeHtml(tiquete.anden)}</span>
        </div>
        <div class="route-grid">
          <div>
            <div class="time">${escapeHtml(formatTimeShort(tiquete.fechaSalida))}</div>
            <div class="city">${escapeHtml(tiquete.origen)}</div>
          </div>
          <div class="route-mid">
            <div>${escapeHtml(formatDuration(tiquete.duracionMin))}</div>
            <div class="route-line"></div>
          </div>
          <div class="right">
            <div class="time">${escapeHtml(llegada)}</div>
            <div class="city">${escapeHtml(tiquete.destino)}</div>
          </div>
        </div>
      </div>

      <div class="info-grid">
        <div class="info-cell">
          <div class="info-label">Pasajero</div>
          <div class="info-val">${escapeHtml(tiquete.pasajero)}</div>
        </div>
        <div class="info-cell">
          <div class="info-label">Documento</div>
          <div class="info-val">${escapeHtml(tiquete.documento)}</div>
        </div>
        <div class="info-cell">
          <div class="info-label">Bus</div>
          <div class="info-val">${escapeHtml(tiquete.placaBus)}</div>
        </div>
        <div class="info-cell">
          <div class="info-label">Silla asignada</div>
          <div class="info-val">${escapeHtml(tiquete.silla)}</div>
        </div>
      </div>

      <div>
        <table class="invoice-table">
          <thead>
            <tr>
              <th>Concepto</th>
              <th class="num">Cant.</th>
              <th class="num">Valor</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Pasaje intermunicipal ${escapeHtml(tiquete.origen)} → ${escapeHtml(tiquete.destino)} (${escapeHtml(tiquete.claseServicio)})</td>
              <td class="num">1</td>
              <td class="num">${precioCop}</td>
            </tr>
            <tr>
              <td>Tasa de uso terminal y seguro obligatorio</td>
              <td class="num">1</td>
              <td class="num">Incluido</td>
            </tr>
          </tbody>
        </table>
        <div class="total-row">
          <span class="total-label">Total pagado</span>
          <span class="total-amount">${precioCop}</span>
        </div>
      </div>
    </section>

    <div class="tear"></div>

    <section class="boarding">
      <div class="boarding-info">
        <span class="boarding-eyebrow">Código de embarque digital</span>
        <span class="boarding-code">${escapeHtml(tiquete.codigoQr)}</span>
        <p class="boarding-note">
          Presenta este documento en PDF o impreso junto con tu documento de identidad al menos 20 minutos antes de la salida en <strong>${escapeHtml(tiquete.anden)}</strong>.
        </p>
      </div>
      <div class="qr-box">${qrSvg}</div>
    </section>

    <footer class="footer">
      <span>Emitido: ${escapeHtml(emitido)} · Tiquete #${tiquete.idTiquete}</span>
      <span>Línea Segura 24/7: 01 8000 412 890 · concierge@viajandoya.co</span>
    </footer>
  </article>
</body>
</html>`;
}

export function printTicketPdf(tiquete: PrintableTicketData): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const html = buildTicketInvoiceHtml(tiquete, logoViajandoYaInline);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return;
  }

  let printed = false;
  const cleanup = () => {
    window.setTimeout(() => iframe.remove(), 300);
  };

  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    win.addEventListener('afterprint', cleanup, { once: true });
    win.focus();
    win.print();
    // Respaldo por si el navegador no dispara afterprint al cancelar.
    window.setTimeout(() => {
      if (iframe.isConnected) iframe.remove();
    }, 60_000);
  };

  doc.open();
  doc.write(html);
  doc.close();

  const img = doc.querySelector('img');
  if (img && !img.complete) {
    img.addEventListener('load', triggerPrint, { once: true });
    img.addEventListener('error', triggerPrint, { once: true });
    window.setTimeout(triggerPrint, 600);
  } else {
    window.setTimeout(triggerPrint, 60);
  }
}
