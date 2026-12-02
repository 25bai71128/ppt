"use client";

import Link from "next/link";
import { AlertBanner } from "@/components/ui/AlertBanner";

export function RouteErrorView({
  title,
  message,
  onRetry,
  homeHref = "/",
  homeLabel = "Back to Home",
}: {
  title: string;
  message: string;
  onRetry: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="max-w-xl rounded-lg border border-[var(--border-subtle)] bg-white p-6">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-navy)]">
          {title}
        </h1>
        <AlertBanner variant="error" className="mt-4">
          {message}
        </AlertBanner>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95"
          >
            Try again
          </button>
          <Link
            href={homeHref}
            className="rounded-md border border-[var(--border-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
          >
            {homeLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
