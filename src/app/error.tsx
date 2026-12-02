"use client";

import { RouteErrorView } from "@/components/ui/RouteErrorView";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <RouteErrorView
      title="Something went wrong"
      message="We could not load this page right now. Please try again."
      onRetry={reset}
      homeHref="/"
      homeLabel="Back to Home"
    />
  );
}
