"use client";

import { RouteErrorView } from "@/components/ui/RouteErrorView";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <RouteErrorView
      title="Admin view unavailable"
      message="Unable to load this admin screen right now. Please try again."
      onRetry={reset}
      homeHref="/admin"
      homeLabel="Back to Admin Overview"
    />
  );
}
