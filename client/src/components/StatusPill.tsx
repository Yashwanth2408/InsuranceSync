import { cn } from "@/lib/utils";
import type { ClaimStatus } from "@shared/schema";
import { STATUS_LABELS } from "@/lib/format";

const STYLES: Record<ClaimStatus, { dot: string; pill: string; text: string }> = {
  ingested: {
    dot: "bg-foreground/40",
    pill: "bg-muted text-muted-foreground border-border",
    text: "text-muted-foreground",
  },
  extracted: {
    dot: "bg-foreground/70",
    pill: "bg-muted text-foreground border-border",
    text: "text-foreground",
  },
  review: {
    dot: "bg-[hsl(var(--warning))]",
    pill: "bg-[hsl(var(--warning)/0.08)] text-[hsl(var(--warning))] border-[hsl(var(--warning)/0.3)]",
    text: "text-[hsl(var(--warning))]",
  },
  approved: {
    dot: "bg-[hsl(var(--success))]",
    pill: "bg-[hsl(var(--success)/0.08)] text-[hsl(var(--success))] border-[hsl(var(--success)/0.3)]",
    text: "text-[hsl(var(--success))]",
  },
  rejected: {
    dot: "bg-[hsl(var(--destructive))]",
    pill: "bg-[hsl(var(--destructive)/0.08)] text-[hsl(var(--destructive))] border-[hsl(var(--destructive)/0.3)]",
    text: "text-[hsl(var(--destructive))]",
  },
};

export function StatusPill({ status, className }: { status: ClaimStatus; className?: string }) {
  const s = STYLES[status];
  return (
    <span
      className={cn("status-pill", s.pill, className)}
      data-testid={`status-pill-${status}`}
    >
      <span className={cn("dot", s.dot)} />
      <span className="font-medium">{STATUS_LABELS[status]}</span>
    </span>
  );
}

export function ConfidenceBadge({ value, className }: { value: number; className?: string }) {
  const level = value < 0.5 ? "low" : value < 0.75 ? "medium" : "high";
  const styles =
    level === "high"
      ? "bg-[hsl(var(--success)/0.08)] text-[hsl(var(--success))] border-[hsl(var(--success)/0.3)]"
      : level === "medium"
        ? "bg-[hsl(var(--warning)/0.08)] text-[hsl(var(--warning))] border-[hsl(var(--warning)/0.3)]"
        : "bg-[hsl(var(--destructive)/0.08)] text-[hsl(var(--destructive))] border-[hsl(var(--destructive)/0.3)]";
  return (
    <span
      className={cn("status-pill tabular", styles, className)}
      data-testid={`confidence-badge-${level}`}
    >
      <span className={cn("dot", level === "high" ? "bg-[hsl(var(--success))]" : level === "medium" ? "bg-[hsl(var(--warning))]" : "bg-[hsl(var(--destructive))]")} />
      {(value * 100).toFixed(0)}%
    </span>
  );
}
