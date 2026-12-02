export function RouteLoadingView({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6"
    >
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          {label}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-soft)]">
          Please wait while portal data loads.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-24 animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)]" />
        <div className="h-24 animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-soft)]" />
      </div>
    </div>
  );
}
