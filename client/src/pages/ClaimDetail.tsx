import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { Check, X, Edit3, Save, ChevronLeft, AlertTriangle, FileText, Cpu, Sparkles } from "lucide-react";

import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusPill, ConfidenceBadge } from "@/components/StatusPill";
import { useIdentity } from "@/contexts/IdentityContext";
import { CLAIM_TYPES, ALL_FIELDS } from "@shared/schema";
import type { AuditEventDTO, ClaimDTO, ExtractedField } from "@shared/schema";
import { FIELD_LABELS, formatCurrency, formatDate, formatFieldValue, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function ClaimDetailPage() {
  const [match, params] = useRoute<{ ref: string }>("/claims/:ref");
  const ref = params?.ref ?? "";
  const { user } = useIdentity();
  const { toast } = useToast();

  const { data: claim, isLoading } = useQuery<ClaimDTO>({
    queryKey: ["/api/claims", ref],
    enabled: Boolean(match && ref),
  });

  const { data: audit } = useQuery<AuditEventDTO[]>({
    queryKey: ["/api/audit", `?claimRef=${ref}`],
    enabled: Boolean(match && ref),
  });

  const commitMutation = useMutation({
    mutationFn: async (decision: "approve" | "reject") => {
      const res = await apiRequest("POST", `/api/claims/${ref}/commit`, { decision });
      return (await res.json()) as ClaimDTO;
    },
    onSuccess: (claim, decision) => {
      queryClient.invalidateQueries({ queryKey: ["/api/claims"] });
      queryClient.invalidateQueries({ queryKey: ["/api/audit"] });
      queryClient.invalidateQueries({ queryKey: ["/api/metrics"] });
      toast({
        title: decision === "approve" ? "Claim approved" : "Claim rejected",
        description: `${claim.claimRef} is now ${claim.status}.`,
      });
    },
    onError: (e: Error) =>
      toast({ title: "Commit failed", description: e.message, variant: "destructive" }),
  });

  if (!match) return null;
  if (isLoading || !claim) {
    return (
      <div className="space-y-4">
        <div className="text-sm text-muted-foreground">Loading claim {ref}…</div>
      </div>
    );
  }

  const isAdjuster = user.role === "adjuster" || user.role === "admin";
  const canCommit = isAdjuster && claim.flaggedFields.length === 0 && claim.status === "review";
  const isFinal = claim.status === "approved" || claim.status === "rejected";

  return (
    <div className="space-y-6" data-testid="page-claim-detail">
      <div>
        <Link
          href="/claims"
          className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground"
          data-testid="link-back-claims"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> All claims
        </Link>
        <div className="flex items-end justify-between gap-6 flex-wrap mt-2">
          <div>
            <div className="font-mono text-sm text-muted-foreground tabular">{claim.claimRef}</div>
            <h1 className="font-display text-2xl font-semibold mt-1 tracking-tight" data-testid="text-claimant-name">
              {claim.extracted.claimant_name ?? <span className="italic text-muted-foreground">Unknown claimant</span>}
            </h1>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <StatusPill status={claim.status} />
              <ConfidenceBadge value={claim.overallConfidence} />
              <span className="status-pill bg-muted text-muted-foreground border-border" data-testid="badge-engine">
                <span className="dot bg-muted-foreground/60" />
                {claim.extractorEngine === "groq" ? <><Sparkles className="h-3 w-3" /> Groq</> : <><Cpu className="h-3 w-3" /> Heuristic</>}
              </span>
              <span className="status-pill bg-muted text-muted-foreground border-border" data-testid="badge-routing">
                <span className="dot bg-muted-foreground/60" />
                Routing: {claim.routingPath}
              </span>
            </div>
          </div>
          <div className="flex gap-2">
            {isAdjuster && !isFinal && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => commitMutation.mutate("reject")}
                  disabled={commitMutation.isPending}
                  data-testid="button-reject-claim"
                >
                  Reject claim
                </Button>
                <Button
                  size="sm"
                  onClick={() => commitMutation.mutate("approve")}
                  disabled={!canCommit || commitMutation.isPending}
                  data-testid="button-approve-claim"
                  title={canCommit ? "Approve and commit" : "Resolve all flagged fields first"}
                >
                  {commitMutation.isPending ? "Committing…" : "Approve & commit"}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <SummaryStat label="Claim value" value={formatCurrency(claim.extracted.claim_value, claim.extracted.claim_currency)} testid="summary-value" />
        <SummaryStat label="Type" value={claim.extracted.claim_type ?? "—"} capitalize testid="summary-type" />
        <SummaryStat label="Incident date" value={claim.extracted.incident_date ?? "—"} testid="summary-date" />
        <SummaryStat label="Policy" value={claim.extracted.policy_number ?? "—"} mono testid="summary-policy" />
      </div>

      <Tabs defaultValue="fields">
        <TabsList data-testid="tabs">
          <TabsTrigger value="fields" data-testid="tab-fields">Extracted fields</TabsTrigger>
          <TabsTrigger value="document" data-testid="tab-document">Document</TabsTrigger>
          <TabsTrigger value="audit" data-testid="tab-audit">Audit trail</TabsTrigger>
        </TabsList>

        <TabsContent value="fields" className="space-y-3 mt-4">
          {ALL_FIELDS.map((field) => (
            <FieldRow
              key={field}
              field={field}
              claim={claim}
              canEdit={isAdjuster && !isFinal}
            />
          ))}
        </TabsContent>

        <TabsContent value="document" className="mt-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                <FileText className="h-4 w-4" />
                {claim.documentName}
                <span className="text-[11px] tabular text-muted-foreground/70 font-normal">
                  ({claim.documentMime}, {claim.documentSize.toLocaleString()} bytes)
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="font-mono text-[11px] whitespace-pre-wrap text-foreground/90 max-h-[60vh] overflow-auto" data-testid="text-document">
                {claim.documentText}
              </pre>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {audit && audit.length > 0 ? (
                <div className="divide-y divide-border">
                  {audit.map((e) => (
                    <div key={e.id} className="px-5 py-3 flex items-start gap-4" data-testid={`audit-row-${e.id}`}>
                      <div className="text-[11px] text-muted-foreground tabular w-32 shrink-0">
                        {formatDate(e.createdAt)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm">
                          <span className="font-medium">{e.actor}</span>{" "}
                          <span className="text-muted-foreground">·</span>{" "}
                          <span className="capitalize text-muted-foreground">{e.actorRole}</span>{" "}
                          <span className="text-muted-foreground">→</span>{" "}
                          <span className="font-mono text-xs">{e.action}</span>
                        </div>
                        {Object.keys(e.payload).length > 0 && (
                          <pre className="text-[11px] text-muted-foreground mt-1 font-mono overflow-x-auto">
                            {JSON.stringify(e.payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-12 text-sm text-muted-foreground text-center">No audit events.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  capitalize,
  mono,
  testid,
}: {
  label: string;
  value: string;
  capitalize?: boolean;
  mono?: boolean;
  testid: string;
}) {
  return (
    <div className="border border-border rounded-md p-3" data-testid={testid}>
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("text-sm font-medium mt-1.5 tabular truncate", mono && "font-mono", capitalize && "capitalize")}>
        {value}
      </div>
    </div>
  );
}

interface FieldRowProps {
  field: ExtractedField;
  claim: ClaimDTO;
  canEdit: boolean;
}

function FieldRow({ field, claim, canEdit }: FieldRowProps) {
  const value = (claim.extracted as any)[field];
  const conf = claim.confidence[field] ?? 0;
  const reason = claim.reasons[field];
  const flagged = claim.flaggedFields.includes(field);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(initialDraft(value));
  const [comment, setComment] = useState("");
  const { toast } = useToast();

  const decisionMutation = useMutation({
    mutationFn: async (action: "approve" | "edit" | "reject") => {
      const body: Record<string, unknown> = { field, action };
      if (comment) body.comment = comment;
      if (action === "edit") body.newValue = parseDraft(field, draft);
      const res = await apiRequest("POST", `/api/claims/${claim.claimRef}/fields`, body);
      return res.json();
    },
    onSuccess: (_, action) => {
      queryClient.invalidateQueries({ queryKey: ["/api/claims", claim.claimRef] });
      queryClient.invalidateQueries({ queryKey: ["/api/claims"] });
      queryClient.invalidateQueries({ queryKey: ["/api/audit"] });
      queryClient.invalidateQueries({ queryKey: ["/api/metrics"] });
      toast({ title: `Field ${action}d`, description: FIELD_LABELS[field] });
      setEditing(false);
      setComment("");
    },
    onError: (e: Error) =>
      toast({ title: "Field update failed", description: e.message, variant: "destructive" }),
  });

  const stateBg = flagged
    ? "border-[hsl(var(--warning)/0.4)] bg-[hsl(var(--warning)/0.04)]"
    : "border-border";

  return (
    <Card className={cn("transition-colors", stateBg)} data-testid={`field-row-${field}`}>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase tracking-wider text-muted-foreground">{FIELD_LABELS[field]}</span>
              {flagged && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-px rounded bg-[hsl(var(--warning)/0.12)] text-[hsl(var(--warning))]">
                  <AlertTriangle className="h-3 w-3" /> FLAGGED
                </span>
              )}
            </div>
            {!editing ? (
              <div
                className={cn(
                  "text-sm font-medium mt-1 break-words",
                  field === "policy_number" && "font-mono",
                )}
                data-testid={`field-value-${field}`}
              >
                {formatFieldValue(field, value)}
              </div>
            ) : (
              <FieldEditor field={field} draft={draft} onChange={setDraft} />
            )}
            {reason && (
              <div className="text-[11px] text-muted-foreground mt-1.5 italic" data-testid={`field-reason-${field}`}>
                {reason}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ConfidenceBadge value={conf} />
            {canEdit && (
              <div className="flex items-center gap-1.5">
                {!editing ? (
                  <>
                    {flagged && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => decisionMutation.mutate("approve")}
                        disabled={decisionMutation.isPending}
                        data-testid={`button-approve-${field}`}
                      >
                        <Check className="h-3.5 w-3.5 mr-1" /> Approve
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDraft(initialDraft(value));
                        setEditing(true);
                      }}
                      data-testid={`button-edit-${field}`}
                    >
                      <Edit3 className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => decisionMutation.mutate("reject")}
                      disabled={decisionMutation.isPending}
                      className="text-[hsl(var(--destructive))]"
                      data-testid={`button-reject-${field}`}
                    >
                      <X className="h-3.5 w-3.5 mr-1" /> Reject
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      onClick={() => decisionMutation.mutate("edit")}
                      disabled={decisionMutation.isPending}
                      data-testid={`button-save-${field}`}
                    >
                      <Save className="h-3.5 w-3.5 mr-1" /> Save
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(false)} data-testid={`button-cancel-${field}`}>
                      Cancel
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        {editing && canEdit && (
          <div className="mt-3">
            <Input
              placeholder="Optional comment for the audit log…"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              data-testid={`input-comment-${field}`}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function initialDraft(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

function parseDraft(field: ExtractedField, draft: string): unknown {
  if (draft.trim() === "") return null;
  if (field === "claim_value") {
    const n = Number(draft.replace(/[, ]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  if (field === "diagnosis_codes") {
    return draft.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  }
  return draft.trim();
}

function FieldEditor({
  field,
  draft,
  onChange,
}: {
  field: ExtractedField;
  draft: string;
  onChange: (s: string) => void;
}) {
  if (field === "claim_type") {
    return (
      <Select value={draft} onValueChange={onChange}>
        <SelectTrigger className="mt-1" data-testid={`select-${field}`}>
          <SelectValue placeholder="Choose claim type" />
        </SelectTrigger>
        <SelectContent>
          {CLAIM_TYPES.map((t) => (
            <SelectItem key={t} value={t} data-testid={`option-${field}-${t}`}>
              {t}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field === "claim_currency") {
    return (
      <Select value={draft} onValueChange={onChange}>
        <SelectTrigger className="mt-1" data-testid={`select-${field}`}>
          <SelectValue placeholder="Currency" />
        </SelectTrigger>
        <SelectContent>
          {["INR", "USD", "EUR", "GBP"].map((t) => (
            <SelectItem key={t} value={t}>
              {t}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field === "adjuster_notes") {
    return (
      <Textarea
        value={draft}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        className="mt-1"
        data-testid={`textarea-${field}`}
      />
    );
  }
  return (
    <Input
      value={draft}
      onChange={(e) => onChange(e.target.value)}
      className="mt-1"
      data-testid={`input-${field}`}
      placeholder={
        field === "incident_date" ? "YYYY-MM-DD" : field === "diagnosis_codes" ? "Comma-separated codes" : ""
      }
    />
  );
}

void formatRelative;
