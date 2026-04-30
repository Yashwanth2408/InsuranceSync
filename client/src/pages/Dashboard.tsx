import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Activity, Layers, ShieldCheck, Sparkles } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusPill, ConfidenceBadge } from "@/components/StatusPill";
import { useIdentity } from "@/contexts/IdentityContext";
import { formatCurrency, formatRelative, fmtPct } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MetricsDTO } from "@shared/schema";

export default function DashboardPage() {
  const { user } = useIdentity();
  const { data, isLoading } = useQuery<MetricsDTO>({ queryKey: ["/api/metrics"] });

  return (
    <div className="space-y-8" data-testid="page-dashboard">
      <div className="flex items-end justify-between gap-6 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            {user.role === "admin" ? "Operations Overview" : user.role === "adjuster" ? "Adjuster Workspace" : "My Claims"}
          </div>
          <h1 className="font-display text-2xl lg:text-[28px] font-semibold mt-1 tracking-tight">
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Schema-locked extraction with mandatory human-in-the-loop review. Every low-confidence field is intercepted before it reaches the system of record.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/intake"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-foreground text-background text-sm font-medium hover-elevate"
            data-testid="link-new-claim"
          >
            New Claim <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          {user.role !== "claimant" && (
            <Link
              href="/review"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-border text-sm font-medium hover-elevate"
              data-testid="link-review-queue"
            >
              Review Queue
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          icon={Layers}
          label="Total Claims"
          value={data?.totals.all}
          isLoading={isLoading}
          testid="kpi-total"
        />
        <KpiCard
          icon={ShieldCheck}
          label="Pending Review"
          value={data?.totals.review}
          accent="warning"
          isLoading={isLoading}
          testid="kpi-review"
        />
        <KpiCard
          icon={Activity}
          label="HITL Rate"
          value={data ? fmtPct(data.hitlRate) : undefined}
          subtext="Claims that triggered human review"
          isLoading={isLoading}
          testid="kpi-hitl"
        />
        <KpiCard
          icon={Sparkles}
          label="Avg. Confidence"
          value={data ? fmtPct(data.averageConfidence) : undefined}
          subtext="Required-field minimum"
          isLoading={isLoading}
          testid="kpi-confidence"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
              14-day intake
            </CardTitle>
          </CardHeader>
          <CardContent>
            <IntakeChart data={data?.intakeByDay ?? []} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
              Confidence distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ConfidenceHistogram buckets={data?.confidenceHistogram ?? []} />
            <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>0%</span>
              <span>50%</span>
              <span>100%</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2">
          <CardHeader className="pb-3 flex-row items-center justify-between">
            <CardTitle className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
              Recent claims
            </CardTitle>
            <Link href="/claims" className="text-xs text-foreground hover:underline" data-testid="link-all-claims">
              View all →
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {data?.recentClaims.length ? (
                data.recentClaims.map((c) => (
                  <Link
                    key={c.claimRef}
                    href={`/claims/${c.claimRef}`}
                    data-testid={`row-recent-${c.claimRef}`}
                    className="flex items-center gap-3 px-5 py-3 hover-elevate"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-xs text-muted-foreground tabular">{c.claimRef}</div>
                      <div className="text-sm font-medium truncate">
                        {c.extracted.claimant_name ?? <span className="text-muted-foreground italic">Unknown claimant</span>}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">{c.documentName}</div>
                    </div>
                    <div className="hidden sm:flex flex-col items-end gap-1.5">
                      <span className="tabular text-sm">
                        {formatCurrency(c.extracted.claim_value, c.extracted.claim_currency ?? "INR")}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{formatRelative(c.createdAt)}</span>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <StatusPill status={c.status} />
                      <ConfidenceBadge value={c.overallConfidence} />
                    </div>
                  </Link>
                ))
              ) : (
                <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                  {isLoading ? "Loading…" : "No claims yet — create your first claim."}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
              Field flag rates
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-0">
            {(data?.fieldFlagRates ?? []).map((row) => (
              <div key={row.field} className="flex items-center gap-3" data-testid={`flagrate-${row.field}`}>
                <div className="text-xs text-muted-foreground capitalize w-32 shrink-0">{row.field.replace(/_/g, " ")}</div>
                <div className="flex-1 h-1.5 rounded-full bg-muted relative overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-foreground rounded-full"
                    style={{ width: `${Math.min(100, row.rate * 100)}%` }}
                  />
                </div>
                <div className="text-xs tabular w-10 text-right text-muted-foreground">{fmtPct(row.rate)}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
              Approved payout (INR)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="font-display text-3xl font-semibold tabular" data-testid="text-payout-total">
              {data ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(data.totalPayoutApprovedINR) : "—"}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Sum of INR-denominated approved claims
            </p>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
              By claim type
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {(data?.byClaimType ?? []).map((row) => (
                <div key={row.type} className="border border-border rounded-md p-3" data-testid={`type-${row.type}`}>
                  <div className="text-xs text-muted-foreground capitalize">{row.type}</div>
                  <div className="text-2xl font-semibold tabular mt-1">{row.count}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

interface KpiProps {
  icon: typeof Activity;
  label: string;
  value: number | string | undefined;
  subtext?: string;
  accent?: "default" | "warning";
  isLoading?: boolean;
  testid: string;
}

function KpiCard({ icon: Icon, label, value, subtext, accent = "default", isLoading, testid }: KpiProps) {
  return (
    <Card className={cn("relative overflow-hidden")} data-testid={testid}>
      <CardContent className="pt-5 pb-5">
        <div className="flex items-center justify-between">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
          <Icon className={cn("h-4 w-4", accent === "warning" ? "text-[hsl(var(--warning))]" : "text-muted-foreground")} />
        </div>
        <div className="font-display text-3xl font-semibold tabular mt-2.5" data-testid={`${testid}-value`}>
          {isLoading ? "—" : value ?? "—"}
        </div>
        {subtext && <p className="text-xs text-muted-foreground mt-1.5">{subtext}</p>}
      </CardContent>
    </Card>
  );
}

function IntakeChart({ data }: { data: MetricsDTO["intakeByDay"] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex items-end gap-1 h-40" data-testid="chart-intake">
      {data.map((d) => (
        <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full group">
          <div
            className="w-full bg-foreground/85 rounded-sm transition-all group-hover:bg-foreground"
            style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count > 0 ? "4px" : "1px" }}
            title={`${d.date}: ${d.count}`}
          />
          <span className="mt-1.5 text-[9px] text-muted-foreground tabular">
            {new Date(d.date).getDate()}
          </span>
        </div>
      ))}
    </div>
  );
}

function ConfidenceHistogram({ buckets }: { buckets: number[] }) {
  const max = Math.max(1, ...buckets);
  return (
    <div className="flex items-end gap-1 h-40" data-testid="chart-confidence">
      {buckets.map((c, i) => {
        const isLow = i < 5;
        return (
          <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
            <div
              className={cn(
                "w-full rounded-sm",
                isLow
                  ? "bg-[hsl(var(--destructive)/0.5)]"
                  : i < 7
                    ? "bg-[hsl(var(--warning)/0.7)]"
                    : "bg-[hsl(var(--success)/0.85)]",
              )}
              style={{ height: `${(c / max) * 100}%`, minHeight: c > 0 ? "4px" : "1px" }}
              title={`${i * 10}-${(i + 1) * 10}%: ${c}`}
            />
          </div>
        );
      })}
    </div>
  );
}
