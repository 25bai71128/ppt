"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to save problem statement.");
        return;
      }
      resetForm();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#17243A]">
          {editingId ? "Edit Problem Statement" : "Create Problem Statement"}
        </h2>
        {error && (
          <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">Domain</label>
            <select
              required
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">PS Number</label>
            <input
              type="number"
              min={1}
              required
              value={psNumber}
              onChange={(e) => setPsNumber(Number(e.target.value))}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">Slug (a-z, 0-9, -)</label>
            <input
              type="text"
              required
              pattern="[a-z0-9-]{2,80}"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as "draft" | "published" | "archived")}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#17243A]">Title</label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#17243A]">Short Description</label>
          <input
            type="text"
            maxLength={500}
            value={shortDesc}
            onChange={(e) => setShortDesc(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#17243A]">
            Brief (Markdown only — raw HTML is stripped)
          </label>
          <textarea
            rows={6}
            maxLength={25000}
            value={bodyMarkdown}
            onChange={(e) => setBodyMarkdown(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs"
          />
        </div>
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={busy || domains.length === 0}
            className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
          >
            {busy ? "Saving..." : editingId ? "Update PS" : "Create PS"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-md border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#17243A]"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F6F8FB] text-xs font-semibold text-[#4B5565]">
            <tr>
              <th className="px-4 py-3">#</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {statements.map((ps) => (
              <tr key={ps.id}>
                <td className="px-4 py-3 font-mono text-xs">PS-{ps.ps_number}</td>
                <td className="px-4 py-3 font-semibold">{ps.title}</td>
                <td className="px-4 py-3 font-mono text-xs text-[#4B5565]">{ps.slug}</td>
                <td className="px-4 py-3 text-xs font-semibold uppercase">{ps.status}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => startEdit(ps)}
                    className="font-semibold text-[#4338CA] hover:underline"
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
