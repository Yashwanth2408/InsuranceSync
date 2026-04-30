import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";

import { Card, CardContent } from "@/components/ui/card";
import { useIdentity } from "@/contexts/IdentityContext";
import { formatDate } from "@/lib/format";
import type { AuditEventDTO } from "@shared/schema";

const ACTION_LABELS: Record<string, string> = {
  "claim.ingested": "Ingested",
  "claim.auto_committed": "Auto-committed",
  "claim.routed_to_review": "Routed → review",
  "claim.approved": "Approved",
  "claim.rejected": "Rejected",
  "field.approve": "Field approved",
  "field.edit": "Field edited",
  "field.reject": "Field rejected",
};

export default function AuditPage() {
  const { user } = useIdentity();
  const { data, isLoading } = useQuery<AuditEventDTO[]>({ queryKey: ["/api/audit"] });

  if (user.role === "claimant") {
    return (
      <div className="text-sm text-muted-foreground" data-testid="audit-forbidden">
        The audit log is restricted to adjusters and admins.
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="page-audit">
      <div>
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Compliance</div>
        <h1 className="font-display text-2xl font-semibold mt-1 tracking-tight">Audit Log</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Every extraction, routing decision, field-level review, and commit is recorded immutably here.
          This is the single source of truth for regulatory review.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">Loading…</div>
          ) : !data || data.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">No events yet.</div>
          ) : (
            <div className="divide-y divide-border">
              {data.map((e) => (
                <div key={e.id} className="px-5 py-3 grid grid-cols-12 gap-4 items-start" data-testid={`audit-${e.id}`}>
                  <div className="col-span-12 sm:col-span-3 text-[11px] text-muted-foreground tabular">
                    {formatDate(e.createdAt)}
                  </div>
                  <div className="col-span-12 sm:col-span-2 text-xs">
                    <div className="font-medium">{e.actor}</div>
                    <div className="text-muted-foreground capitalize">{e.actorRole}</div>
                  </div>
                  <div className="col-span-12 sm:col-span-2 text-xs">
                    <span className="font-mono">{ACTION_LABELS[e.action] ?? e.action}</span>
                  </div>
                  <div className="col-span-12 sm:col-span-2">
                    <Link
                      href={`/claims/${e.claimRef}`}
                      className="font-mono text-xs hover:underline"
                      data-testid={`audit-link-${e.id}`}
                    >
                      {e.claimRef}
                    </Link>
                  </div>
                  <div className="col-span-12 sm:col-span-3 text-[11px] text-muted-foreground font-mono break-all">
                    {Object.keys(e.payload).length > 0 ? summarizePayload(e.payload) : "—"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function summarizePayload(p: Record<string, unknown>): string {
  const keys = Object.keys(p);
  if (keys.length === 0) return "—";
  return keys
    .slice(0, 3)
    .map((k) => `${k}=${stringifyShort(p[k])}`)
    .join(", ");
}

function stringifyShort(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return `[${v.length}]`;
  if (typeof v === "object") return "{…}";
  const s = String(v);
  return s.length > 40 ? s.slice(0, 37) + "…" : s;
}
