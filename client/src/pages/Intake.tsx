import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Upload, ArrowLeft, ArrowRight, CheckCircle2, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { CLAIM_TYPES } from "@shared/schema";
import type { ClaimDTO, ClaimType } from "@shared/schema";
import { cn } from "@/lib/utils";

const STEPS = ["Document", "Context", "Submit"] as const;

const SAMPLES: { label: string; text: string; type: ClaimType }[] = [
  {
    label: "Hospital discharge (clean)",
    type: "medical",
    text: `METRO MULTI-SPECIALTY HOSPITAL — DISCHARGE & CLAIM SUMMARY

Claimant Name: Jonathan Reyes
Policy Number: POL-MD-77001-2025
Date of Admission: 2025-10-08
Date of Discharge: 2025-10-12
ICD-10: J20.9 with secondary code R05
Total Hospital Bill: INR 1,42,300.00
Adjuster Notes: Acute bronchitis, room-rent within sub-limits, all bills attached.`,
  },
  {
    label: "Vehicle collision (handwritten)",
    type: "vehicle",
    text: `[Simulated OCR — handwritten form]
Name: M. ?artin (illegible last name)
Policy: 38?1-AC
Incident date: 7/4
Amount: approx 4,20,000
Notes: minor accident, witness statements pending. Document edges torn.`,
  },
  {
    label: "Property damage (UK)",
    type: "property",
    text: `MARSHFIELD ASSESSORS — PROPERTY DAMAGE EVALUATION

Name: Helena Wright
Policy Number: POL-PR-44115
Date of Loss: 12 Apr 2025
Estimated Damage: £ 24,800.00
Remarks: Living-room flood after burst pipe. Photos attached.`,
  },
];

export default function IntakePage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [documentName, setDocumentName] = useState("");
  const [documentMime, setDocumentMime] = useState("text/plain");
  const [documentSize, setDocumentSize] = useState(0);
  const [documentText, setDocumentText] = useState("");
  const [claimType, setClaimType] = useState<ClaimType | undefined>();
  const [notes, setNotes] = useState("");

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/claims", {
        documentName: documentName.trim() || "untitled.txt",
        documentMime,
        documentSize: documentSize || documentText.length,
        documentText,
        claimType,
        notes,
      });
      return (await res.json()) as ClaimDTO;
    },
    onSuccess: (claim) => {
      queryClient.invalidateQueries({ queryKey: ["/api/claims"] });
      queryClient.invalidateQueries({ queryKey: ["/api/metrics"] });
      const flagged = claim.flaggedFields.length;
      toast({
        title: flagged === 0 ? "Claim auto-committed" : "Claim routed to HITL review",
        description:
          flagged === 0
            ? `${claim.claimRef} passed all confidence thresholds.`
            : `${flagged} field(s) below threshold — adjuster review required.`,
      });
      setLocation(`/claims/${claim.claimRef}`);
    },
    onError: (e: Error) => {
      toast({ title: "Submission failed", description: e.message, variant: "destructive" });
    },
  });

  const onFile = async (file: File) => {
    setDocumentName(file.name);
    setDocumentMime(file.type || "application/octet-stream");
    setDocumentSize(file.size);
    if (file.type.startsWith("text/") || file.name.endsWith(".txt") || file.name.endsWith(".md")) {
      const text = await file.text();
      setDocumentText(text.slice(0, 20_000));
    } else {
      setDocumentText(
        `[Binary upload received: ${file.name} (${file.type || "unknown"}, ${file.size} bytes)]\n` +
          `\nThis build does not bundle Tesseract OCR. Paste the document text below, or the server's simulated OCR will run.`,
      );
    }
  };

  const canNext = step === 0 ? documentText.trim().length > 0 : true;
  const submitting = mutation.isPending;

  return (
    <div className="space-y-8 max-w-3xl" data-testid="page-intake">
      <div>
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Intake</div>
        <h1 className="font-display text-2xl font-semibold mt-1 tracking-tight">New Claim</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Upload a claim document. The extractor produces a schema-locked output;
          any field below the confidence threshold is held in the HITL review queue.
        </p>
      </div>

      <ol className="flex items-center gap-3" data-testid="stepper">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2 flex-1">
            <div
              className={cn(
                "h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold tabular border",
                i === step
                  ? "bg-foreground text-background border-foreground"
                  : i < step
                    ? "bg-foreground/80 text-background border-foreground/80"
                    : "bg-background text-muted-foreground",
              )}
              data-testid={`step-${i}`}
            >
              {i < step ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
            </div>
            <span className={cn("text-sm font-medium", i === step ? "text-foreground" : "text-muted-foreground")}>
              {s}
            </span>
            {i < STEPS.length - 1 && <div className="flex-1 h-px bg-border" />}
          </li>
        ))}
      </ol>

      <Card>
        <CardContent className="pt-6 pb-6 space-y-5">
          {step === 0 && (
            <div className="space-y-5" data-testid="step-document">
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Upload</Label>
                <div className="mt-2 border border-dashed border-border rounded-md p-6 text-center bg-muted/30">
                  <FileText className="h-6 w-6 text-muted-foreground mx-auto" />
                  <p className="text-sm mt-2">
                    Drop a .txt or paste a transcript below.{" "}
                    <span className="text-muted-foreground">PDFs/images route through simulated OCR.</span>
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.pdf,.jpg,.jpeg,.png,application/pdf,image/*,text/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
                    data-testid="input-file"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => fileInputRef.current?.click()}
                    data-testid="button-browse"
                  >
                    <Upload className="h-3.5 w-3.5 mr-1.5" /> Browse files
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Document name</Label>
                  <Input
                    value={documentName}
                    onChange={(e) => setDocumentName(e.target.value)}
                    placeholder="e.g. claim-001.txt"
                    className="mt-1"
                    data-testid="input-document-name"
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">MIME type</Label>
                  <Input
                    value={documentMime}
                    onChange={(e) => setDocumentMime(e.target.value)}
                    className="mt-1"
                    data-testid="input-mime"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Document text</Label>
                  <div className="flex gap-1.5">
                    {SAMPLES.map((s) => (
                      <Button
                        key={s.label}
                        variant="ghost"
                        size="sm"
                        className="text-[11px] h-7"
                        onClick={() => {
                          setDocumentText(s.text);
                          setDocumentName(`${s.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.txt`);
                          setDocumentMime("text/plain");
                          setClaimType(s.type);
                        }}
                        data-testid={`button-sample-${s.label.toLowerCase().replace(/\s+/g, "-")}`}
                      >
                        {s.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <Textarea
                  value={documentText}
                  onChange={(e) => setDocumentText(e.target.value)}
                  rows={12}
                  placeholder="Paste claim form, hospital report, police report, or any unstructured claim document…"
                  className="font-mono text-xs mt-1"
                  data-testid="textarea-document"
                />
                <p className="text-[11px] text-muted-foreground mt-1.5 tabular">
                  {documentText.length.toLocaleString()} characters
                </p>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5" data-testid="step-context">
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Claim type (optional hint)</Label>
                <RadioGroup
                  value={claimType ?? ""}
                  onValueChange={(v) => setClaimType(v as ClaimType)}
                  className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  {CLAIM_TYPES.map((t) => (
                    <Label
                      key={t}
                      className={cn(
                        "border border-border rounded-md px-3 py-2.5 cursor-pointer hover-elevate flex items-center gap-2",
                        claimType === t && "border-foreground bg-accent",
                      )}
                      data-testid={`radio-type-${t}`}
                    >
                      <RadioGroupItem value={t} />
                      <span className="capitalize text-sm">{t}</span>
                    </Label>
                  ))}
                </RadioGroup>
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Providing a type up-front gives the extractor a high-confidence prior.
                </p>
              </div>

              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Operator notes</Label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={4}
                  placeholder="Any context for the adjuster (priority, document condition, related claims)…"
                  className="mt-1"
                  data-testid="textarea-notes"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5" data-testid="step-submit">
              <h3 className="text-sm font-semibold">Review &amp; submit</h3>
              <dl className="grid grid-cols-3 gap-y-3 gap-x-4 text-sm">
                <dt className="col-span-1 text-muted-foreground">Document</dt>
                <dd className="col-span-2 font-mono text-xs">{documentName || "untitled.txt"} ({documentMime})</dd>
                <dt className="col-span-1 text-muted-foreground">Length</dt>
                <dd className="col-span-2 tabular">{documentText.length.toLocaleString()} characters</dd>
                <dt className="col-span-1 text-muted-foreground">Claim type hint</dt>
                <dd className="col-span-2 capitalize">{claimType ?? "(auto-infer)"}</dd>
                <dt className="col-span-1 text-muted-foreground">Notes</dt>
                <dd className="col-span-2 whitespace-pre-wrap">{notes || "—"}</dd>
              </dl>
              <p className="text-xs text-muted-foreground border-t border-border pt-4">
                Submitting will run the schema-locked extractor. If any required field falls below the confidence
                threshold, the claim is held for HITL review and will <strong>not</strong> commit silently.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <Button
              variant="ghost"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              data-testid="button-step-back"
            >
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button
                size="sm"
                disabled={!canNext}
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                data-testid="button-step-next"
              >
                Next <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={submitting || !documentText.trim()}
                onClick={() => mutation.mutate()}
                data-testid="button-submit-claim"
              >
                {submitting ? "Extracting…" : "Submit claim"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
