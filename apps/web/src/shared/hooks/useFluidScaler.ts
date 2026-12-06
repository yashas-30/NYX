/**
 * useFluidScaler
 *
 * Deprecated no-op: root `html` font-size now respects the user/OS text-scale
 * preference (`<meta name="text-scale" content="scale" />`) without recalculating
 * global rem measurements on window resize.
 */
export function useFluidScaler() {
  // Intentionally a no-op to preserve crisp 1rem typography and avoid resize reflows.
}
