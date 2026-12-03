"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";

interface DomainOption {
  id: string;
  name: string;
}

interface PsItem {
  id: string;
  domain_id: string;
  ps_number: number;
  slug: string;
  title: string;
  short_description: string | null;
  body_markdown: string | null;
  status: "draft" | "published" | "archived";
}

export function AdminPsClient({
  domains,
  statements,
}: {
  domains: DomainOption[];
  statements: PsItem[];
}) {
  const router = useRouter();
  const formHeadingRef = useRef<HTMLHeadingElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [domainId, setDomainId] = useState(domains[0]?.id ?? "");
  const [psNumber, setPsNumber] = useState(1);
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [shortDesc, setShortDesc] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [status, setStatus] = useState<"draft" | "published" | "archived">("draft");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function startEdit(ps: PsItem) {
    setEditingId(ps.id);
    setDomainId(ps.domain_id);
    setPsNumber(ps.ps_number);
    setSlug(ps.slug);
    setTitle(ps.title);
    setShortDesc(ps.short_description ?? "");
    setBodyMarkdown(ps.body_markdown ?? "");
    setStatus(ps.status);
    setError(null);
    setSuccess(null);
    requestAnimationFrame(() => {
      formHeadingRef.current?.focus();
    });
  }

  function resetForm() {
    setEditingId(null);
    setPsNumber(1);
    setSlug("");
    setTitle("");
    setShortDesc("");
    setBodyMarkdown("");
    setStatus("draft");
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const wasEditing = Boolean(editingId);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/problem-statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          domain_id: domainId,
          ps_number: psNumber,
          slug,
          title,
          short_description: shortDesc,
          body_markdown: bodyMarkdown,
          status,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to save problem statement.");
        return;
      }
      resetForm();
      setSuccess(
        wasEditing ? "Problem statement updated." : "Problem statement created."
      );
      router.refresh();
    } catch {
      setError("Network error while saving problem statement.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border border-[var(--border-subtle)] bg-white p-5 sm:p-6"
      >
        <fieldset disabled={busy} className="space-y-4">
        <h2
          ref={formHeadingRef}
          tabIndex={-1}
          className="font-display text-lg font-bold text-[var(--ink-navy)] focus:outline-none"
        >
          {editingId ? "Edit Problem Statement" : "Create Problem Statement"}
        </h2>
        {error && (
          <AlertBanner id="ps-form-error" variant="error">
            {error}
          </AlertBanner>
        )}
        {success && (
          <AlertBanner id="ps-form-success" variant="success">
            {success}
          </AlertBanner>
        )}
        {domains.length === 0 && (
          <AlertBanner variant="info">
            <span>Create at least one domain before adding problem statements. </span>
            <Link
              href="/admin/domains"
              className="font-semibold text-[var(--indigo)] underline"
            >
              Go to Manage Domains →
            </Link>
          </AlertBanner>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="ps-domain"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Domain
            </label>
            <select
              id="ps-domain"
              required
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="ps-number"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              PS Number
            </label>
            <input
              id="ps-number"
              type="number"
              min={1}
              required
              value={psNumber}
              onChange={(e) => setPsNumber(Number(e.target.value))}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>
          <div>
            <label
              htmlFor="ps-slug"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Slug (a-z, 0-9, -)
            </label>
            <input
              id="ps-slug"
              type="text"
              required
              pattern="[a-z0-9-]{2,80}"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-sm text-[var(--ink-navy)]"
            />
          </div>
          <div>
            <label
              htmlFor="ps-status"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Status
            </label>
            <select
              id="ps-status"
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as "draft" | "published" | "archived")
              }
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>
        <div>
          <label
            htmlFor="ps-title"
            className="block text-xs font-semibold text-[var(--ink-navy)]"
          >
            Title
          </label>
          <input
            id="ps-title"
            type="text"
            required
            minLength={3}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
          />
        </div>
        <div>
          <label
            htmlFor="ps-short-desc"
            className="block text-xs font-semibold text-[var(--ink-navy)]"
          >
            Short Description
          </label>
          <input
            id="ps-short-desc"
            type="text"
            maxLength={500}
            value={shortDesc}
            onChange={(e) => setShortDesc(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
          />
        </div>
        <div>
          <label
            htmlFor="ps-markdown"
            className="block text-xs font-semibold text-[var(--ink-navy)]"
          >
            Brief (Markdown only — raw HTML is stripped)
          </label>
          <textarea
            id="ps-markdown"
            rows={6}
            maxLength={25000}
            value={bodyMarkdown}
            onChange={(e) => setBodyMarkdown(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-xs text-[var(--ink-navy)]"
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy || domains.length === 0}
            className="rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy ? "Saving..." : editingId ? "Update PS" : "Create PS"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              disabled={busy}
              className="rounded-md border border-[var(--border-strong)] bg-white px-4 py-2 text-sm font-semibold text-[var(--ink-navy)] hover:bg-[var(--bg-soft)]"
            >
              Cancel
            </button>
          )}
        </div>
        </fieldset>
      </form>

      {statements.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--ink-navy)]">
            No problem statements yet.
          </p>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            Use the form above to draft or publish your first problem statement brief.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Problem statements list</caption>
            <thead className="bg-[var(--bg-soft)] text-xs font-semibold text-[var(--muted-soft)]">
              <tr>
                <th scope="col" className="px-4 py-3">
                  #
                </th>
                <th scope="col" className="px-4 py-3">
                  Title
                </th>
                <th scope="col" className="px-4 py-3">
                  Slug
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Edit
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {statements.map((ps) => (
                <tr key={ps.id}>
                  <td className="px-4 py-3 font-mono text-xs">PS-{ps.ps_number}</td>
                  <td className="px-4 py-3 font-semibold text-[var(--ink-navy)]">
                    {ps.title}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--muted-soft)]">
                    {ps.slug}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold uppercase text-[var(--ink-navy)]">
                    {ps.status}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => startEdit(ps)}
                      disabled={busy}
                      aria-label={`Edit PS-${ps.ps_number}: ${ps.title}`}
                      className="font-semibold text-[var(--indigo)] hover:underline"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
