export const TOTAL_DIORAMA_FRAMES = 180;
export const REVEAL_SCROLL_THRESHOLD = 0.88;

export function getDioramaFrameUrl(frameIndex: number): string {
  const clamped = Math.min(
    TOTAL_DIORAMA_FRAMES,
    Math.max(1, Math.round(frameIndex)),
  );
  return `/frames/ezgif-frame-${String(clamped).padStart(3, '0')}.jpg`;
}
