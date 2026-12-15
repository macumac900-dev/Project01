/** Tiny haptic pulse on devices that support it; harmless elsewhere. */
export function haptic(ms = 8): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* haptics are a progressive enhancement */
  }
}

export function isCoarsePointer(): boolean {
  if (typeof window === 'undefined') return false;
  if (!window.matchMedia) return navigator.maxTouchPoints > 0;
  if (window.matchMedia('(pointer: coarse)').matches) return true;
  // Tablets and hybrid devices report a fine pointer but no hover.
  return window.matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
