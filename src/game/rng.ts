/** Mulberry32 step: advances `source.rngState` and returns a number in [0, 1). */
export function nextRandom(source: { rngState: number }): number {
  source.rngState = (source.rngState + 0x6d2b79f5) >>> 0;
  let t = source.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
