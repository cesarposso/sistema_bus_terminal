import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function parseSeatSelection(
  raw: string,
  maxSeats = 5,
  totalSeats = 40,
): string[] | null {
  const tokens = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (tokens.length === 0 || tokens.length > maxSeats) {
    return null;
  }

  const unique: string[] = [];
  const seen = new Set<number>();
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) return null;
    const num = Number(token);
    if (!Number.isInteger(num) || num < 1 || num > totalSeats || seen.has(num)) {
      return null;
    }
    seen.add(num);
    unique.push(String(num));
  }
  return unique;
}
