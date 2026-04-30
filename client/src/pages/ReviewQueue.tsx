import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AlertTriangle } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { ConfidenceBadge } from "@/components/StatusPill";
import { useIdentity } from "@/contexts/IdentityContext";
import { FIELD_LABELS, formatCurrency, formatRelative } from "@/lib/format";
import type { ClaimDTO } from "@shared/schema";

export default function ReviewQueuePage() {
  const { user } = useIdentity();
  const { data, isLoading } = useQuery<ClaimDTO[]>({
    queryKey: ["/api/claims", "?status=review"],
  });

  if (user.role === "claimant") {
    return (
      <div className="text-sm text-muted-foreground" data-testid="review-forbidden">
        The HITL review queue is restricted to adjusters and admins.
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="page-review">
      <div>
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">HITL Compliance Gate</div>
        <h1 className="font-display text-2xl font-semibold mt-1 tracking-tight">Review Queue</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Every claim with at least one field below the confidence threshold is held here.
          Hallucinated values cannot enter the system of record without explicit human approval.
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading queue…</div>
      ) : !data || data.length === 0 ? (
        <Card>
          <CardContent className="px-6 py-12 text-center">
            <div className="font-display text-base font-medium">Queue is empty</div>
            <div className="text-sm text-muted-foreground mt-1">
              No claims are currently flagged for review.
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.map((c) => (
            <Link
              key={c.claimRef}
              href={`/claims/${c.claimRef}`}
              className="block"
              data-testid={`review-card-${c.claimRef}`}
            >
              <Card className="hover-elevate">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-muted-foreground tabular">{c.claimRef}</div>
                      <div className="text-base font-medium mt-0.5">
                        {c.extracted.claimant_name ?? <span className="italic text-muted-foreground">Unknown claimant</span>}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {c.documentName} · {formatRelative(c.createdAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-sm tabular text-muted-foreground">
                        {formatCurrency(c.extracted.claim_value, c.extracted.claim_currency)}
                      </span>
                      <ConfidenceBadge value={c.overallConfidence} />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {c.flaggedFields.map((f) => (
                      <span
                        key={f}
                        className="status-pill bg-[hsl(var(--warning)/0.08)] text-[hsl(var(--warning))] border-[hsl(var(--warning)/0.3)]"
                        data-testid={`review-flag-${c.claimRef}-${f}`}
                      >
                        <AlertTriangle className="h-3 w-3" /> {FIELD_LABELS[f]}
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
