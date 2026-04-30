import type { ClaimStatus, ExtractedField } from "@shared/schema";

export const FIELD_LABELS: Record<ExtractedField, string> = {
  claimant_name: "Claimant Name",
  policy_number: "Policy Number",
  incident_date: "Incident Date",
  claim_value: "Claim Value",
  claim_currency: "Currency",
  claim_type: "Claim Type",
  diagnosis_codes: "Diagnosis Codes",
  adjuster_notes: "Adjuster Notes",
};

export const STATUS_LABELS: Record<ClaimStatus, string> = {
  ingested: "Ingested",
  extracted: "Extracted",
  review: "In Review",
  approved: "Approved",
  rejected: "Rejected",
};

export function formatCurrency(value: number | null | undefined, currency: string | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const code = currency ?? "INR";
  try {
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${value.toLocaleString()}`;
  }
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString();
}

export function formatDate(ts: number | string | null | undefined): string {
  if (!ts) return "—";
  const d = typeof ts === "number" ? new Date(ts) : new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.round(hr / 24);
  if (d < 14) return `${d}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function fmtPct(n: number): string {
  return `${(n * 100).toFixed(0)}%`;
}

export function confidenceLevel(c: number): "low" | "medium" | "high" {
  if (c < 0.5) return "low";
  if (c < 0.75) return "medium";
  return "high";
}

export function formatFieldValue(field: ExtractedField, value: unknown): string {
  if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) return "—";
  if (Array.isArray(value)) return value.join(", ");
  if (field === "claim_value" && typeof value === "number") return value.toLocaleString();
  return String(value);
}
