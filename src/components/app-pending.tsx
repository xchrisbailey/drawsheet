import { BrandMark } from "#/components/brand-mark.tsx";

/**
 * Route-loading fallback. TanStack Router suspends the outgoing route while a
 * pending match loads, so without a pending component React hides the old page
 * and paints an empty one until the loader settles.
 */
export function AppPending() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-dvh bg-bg flex flex-col items-center justify-center gap-3 p-6 text-text-muted"
    >
      <BrandMark />
      <p className="text-callout">Loading…</p>
    </div>
  );
}
