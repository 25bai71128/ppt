import {
  CheckCircle2,
  Clock,
  FileCheck2,
  FileMinus2,
  XCircle,
} from "lucide-react";

export type PortalStatus =
  | "not_submitted"
  | "submitted"
  | "under_review"
  | "selected"
  | "rejected";

const STATUS_MAP: Record<
  PortalStatus,
  {
    label: string;
    classes: string;
    Icon: typeof FileMinus2;
  }
> = {
  not_submitted: {
    label: "Not Submitted",
    classes:
      "bg-[var(--bg-soft)] text-[var(--muted-soft)] border-[var(--border-strong)]",
    Icon: FileMinus2,
  },
  submitted: {
    label: "Submitted (File Received)",
    classes:
      "bg-[#EEF2FF] text-[var(--indigo)] border-[#C7D2FE]",
    Icon: FileCheck2,
  },
  under_review: {
    label: "Under Review",
    classes:
      "bg-[#FEF7E6] text-[var(--warning)] border-[#F3D08A]",
    Icon: Clock,
  },
  selected: {
    label: "Selected",
    classes:
      "bg-[#ECFDF5] text-[var(--success)] border-[#A7F3D0]",
    Icon: CheckCircle2,
  },
  rejected: {
    label: "Rejected",
    classes:
      "bg-[#FEF2F2] text-[var(--danger)] border-[#FECACA]",
    Icon: XCircle,
  },
};

export function StatusBadge({ status }: { status: PortalStatus }) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.not_submitted;
  const { Icon } = cfg;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
