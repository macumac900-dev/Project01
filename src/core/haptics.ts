/** Small, best-effort haptic pulse for touch devices. */
export function haptic(pattern: number | number[] = 8): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* Vibration is optional; ignore unsupported or blocked calls. */
  }
}
