"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertBanner } from "@/components/ui/AlertBanner";

interface DomainItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  status: "draft" | "published" | "archived";
}

export function AdminDomainsClient({ domains }: { domains: DomainItem[] }) {
  const router = useRouter();
  const formHeadingRef = useRef<HTMLHeadingElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [displayOrder, setDisplayOrder] = useState(0);
  const [status, setStatus] = useState<"draft" | "published" | "archived">("draft");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function startEdit(d: DomainItem) {
    setEditingId(d.id);
    setName(d.name);
    setSlug(d.slug);
    setDescription(d.description ?? "");
    setDisplayOrder(d.display_order);
    setStatus(d.status);
    setError(null);
    setSuccess(null);
    requestAnimationFrame(() => {
      formHeadingRef.current?.focus();
    });
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setSlug("");
    setDescription("");
    setDisplayOrder(0);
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
      const res = await fetch("/api/admin/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name,
          slug,
          description,
          display_order: displayOrder,
          status,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to save domain.");
        return;
      }
      resetForm();
      setSuccess(wasEditing ? "Domain updated." : "Domain created.");
      router.refresh();
    } catch {
      setError("Network error while saving domain.");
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
          {editingId ? "Edit Domain" : "Create Domain"}
        </h2>
        {error && (
          <AlertBanner id="domain-form-error" variant="error">
            {error}
          </AlertBanner>
        )}
        {success && (
          <AlertBanner id="domain-form-success" variant="success">
            {success}
          </AlertBanner>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="domain-name"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Name
            </label>
            <input
              id="domain-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>
          <div>
            <label
              htmlFor="domain-slug"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Slug (a-z, 0-9, -)
            </label>
            <input
              id="domain-slug"
              type="text"
              required
              pattern="[a-z0-9-]{2,60}"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 font-mono text-sm text-[var(--ink-navy)]"
            />
          </div>
          <div>
            <label
              htmlFor="domain-order"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Display Order
            </label>
            <input
              id="domain-order"
              type="number"
              min={0}
              max={9999}
              value={displayOrder}
              onChange={(e) => setDisplayOrder(Number(e.target.value))}
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
            />
          </div>
          <div>
            <label
              htmlFor="domain-status"
              className="block text-xs font-semibold text-[var(--ink-navy)]"
            >
              Status
            </label>
            <select
              id="domain-status"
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
            htmlFor="domain-description"
            className="block text-xs font-semibold text-[var(--ink-navy)]"
          >
            Description
          </label>
          <textarea
            id="domain-description"
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-navy)]"
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[var(--indigo)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy ? "Saving..." : editingId ? "Update Domain" : "Create Domain"}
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

      {domains.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-soft)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--ink-navy)]">
            No challenge domains yet.
          </p>
          <p className="mt-1 text-xs text-[var(--muted-soft)]">
            Create your first domain using the form above so problem statements can be
            assigned to it.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Challenge domains list</caption>
            <thead className="bg-[var(--bg-soft)] text-xs font-semibold text-[var(--muted-soft)]">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Order
                </th>
                <th scope="col" className="px-4 py-3">
                  Name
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
              {domains.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-mono text-xs">{d.display_order}</td>
                  <td className="px-4 py-3 font-semibold text-[var(--ink-navy)]">
                    {d.name}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--muted-soft)]">
                    {d.slug}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold uppercase text-[var(--ink-navy)]">
                    {d.status}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => startEdit(d)}
                      disabled={busy}
                      aria-label={`Edit domain: ${d.name}`}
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
