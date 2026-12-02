"use client";

import { RouteErrorView } from "@/components/ui/RouteErrorView";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <RouteErrorView
      title="Dashboard unavailable"
      message="Unable to load your team dashboard right now. Please try again."
      onRetry={reset}
      homeHref="/dashboard"
      homeLabel="Reload Dashboard"
    />
  );
}
