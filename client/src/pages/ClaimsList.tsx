import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Search, Filter } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { StatusPill, ConfidenceBadge } from "@/components/StatusPill";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatRelative } from "@/lib/format";
import type { ClaimDTO } from "@shared/schema";

const STATUS_FILTERS = ["all", "review", "approved", "rejected"] as const;

export default function ClaimsListPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]>("all");

  const queryKey = useMemo(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status !== "all") params.set("status", status);
    const qs = params.toString();
    return ["/api/claims", qs ? `?${qs}` : ""];
  }, [q, status]);

  const { data, isLoading } = useQuery<ClaimDTO[]>({ queryKey });

  return (
    <div className="space-y-6" data-testid="page-claims-list">
      <div>
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Records</div>
        <h1 className="font-display text-2xl font-semibold mt-1 tracking-tight">Claims</h1>
        <p className="text-sm text-muted-foreground mt-1">
          All ingested claims, sorted by most recent.
        </p>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by claim ref, document, or submitter…"
            className="pl-8"
            data-testid="input-search"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-muted-foreground" />
          <Select value={status} onValueChange={(v) => setStatus(v as (typeof STATUS_FILTERS)[number])}>
            <SelectTrigger className="w-[160px]" data-testid="select-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((s) => (
                <SelectItem key={s} value={s} data-testid={`option-status-${s}`}>
                  {s === "all" ? "All statuses" : s.charAt(0).toUpperCase() + s.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="grid grid-cols-12 px-5 py-3 border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
            <div className="col-span-3">Claim</div>
            <div className="col-span-3">Claimant</div>
            <div className="col-span-2">Type</div>
            <div className="col-span-1 text-right">Value</div>
            <div className="col-span-1 text-right">Conf.</div>
            <div className="col-span-2 text-right">Status</div>
          </div>
          {isLoading ? (
            <div className="px-5 py-4 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : data && data.length > 0 ? (
            <div className="divide-y divide-border">
              {data.map((c) => (
                <Link
                  key={c.claimRef}
                  href={`/claims/${c.claimRef}`}
                  data-testid={`row-claim-${c.claimRef}`}
                  className="grid grid-cols-12 px-5 py-3 items-center hover-elevate"
                >
                  <div className="col-span-3 min-w-0">
                    <div className="font-mono text-xs text-muted-foreground tabular">{c.claimRef}</div>
                    <div className="text-xs text-muted-foreground truncate">{c.documentName}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{formatRelative(c.createdAt)}</div>
                  </div>
                  <div className="col-span-3 min-w-0 text-sm truncate">
                    {c.extracted.claimant_name ?? <span className="italic text-muted-foreground">—</span>}
                  </div>
                  <div className="col-span-2 text-sm capitalize">
                    {c.extracted.claim_type ?? <span className="italic text-muted-foreground">—</span>}
                  </div>
                  <div className="col-span-1 text-sm tabular text-right truncate">
                    {formatCurrency(c.extracted.claim_value, c.extracted.claim_currency ?? "INR")}
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <ConfidenceBadge value={c.overallConfidence} />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <StatusPill status={c.status} />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">
              No claims match this filter.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
