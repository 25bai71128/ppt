"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [displayOrder, setDisplayOrder] = useState(0);
  const [status, setStatus] = useState<"draft" | "published" | "archived">("draft");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEdit(d: DomainItem) {
    setEditingId(d.id);
    setName(d.name);
    setSlug(d.slug);
    setDescription(d.description ?? "");
    setDisplayOrder(d.display_order);
    setStatus(d.status);
    setError(null);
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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Unable to save domain.");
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
          {editingId ? "Edit Domain" : "Create Domain"}
        </h2>
        {error && (
          <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B42318]">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">Slug (a-z, 0-9, -)</label>
            <input
              type="text"
              required
              pattern="[a-z0-9-]{2,60}"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#17243A]">Display Order</label>
            <input
              type="number"
              min={0}
              max={9999}
              value={displayOrder}
              onChange={(e) => setDisplayOrder(Number(e.target.value))}
              className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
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
          <label className="block text-xs font-semibold text-[#17243A]">Description</label>
          <textarea
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
          />
        </div>
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[#4338CA] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50"
          >
            {busy ? "Saving..." : editingId ? "Update Domain" : "Create Domain"}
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
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {domains.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-3 font-mono text-xs">{d.display_order}</td>
                <td className="px-4 py-3 font-semibold">{d.name}</td>
                <td className="px-4 py-3 font-mono text-xs text-[#4B5565]">{d.slug}</td>
                <td className="px-4 py-3 text-xs font-semibold uppercase">{d.status}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => startEdit(d)}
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
