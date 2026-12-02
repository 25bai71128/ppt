import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";

export type AlertVariant = "error" | "success" | "warning" | "info";

const VARIANT_CONFIG: Record<
  AlertVariant,
  {
    container: string;
    Icon: typeof AlertCircle;
    role: "alert" | "status";
  }
> = {
  error: {
    container:
      "border-[#FECACA] bg-[#FEF2F2] text-[var(--danger)]",
    Icon: AlertCircle,
    role: "alert",
  },
  warning: {
    container:
      "border-[#F3D08A] bg-[#FEF7E6] text-[var(--warning)]",
    Icon: AlertTriangle,
    role: "alert",
  },
  success: {
    container:
      "border-[#A7F3D0] bg-[#ECFDF5] text-[var(--success)]",
    Icon: CheckCircle2,
    role: "status",
  },
  info: {
    container:
      "border-[#C7D2FE] bg-[#EEF2FF] text-[var(--indigo)]",
    Icon: Info,
    role: "status",
  },
};

export function AlertBanner({
  variant,
  title,
  children,
  className = "",
  id,
}: {
  variant: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const cfg = VARIANT_CONFIG[variant];
  const { Icon } = cfg;

  return (
    <div
      id={id}
      role={cfg.role}
      aria-live={cfg.role === "status" ? "polite" : undefined}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${cfg.container} ${className}`.trim()}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "mt-1" : undefined}>{children}</div>
      </div>
    </div>
  );
}
