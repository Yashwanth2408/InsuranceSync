import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Domain enums + helpers                                                     */
/* -------------------------------------------------------------------------- */

export const ROLES = ["claimant", "adjuster", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const CLAIM_TYPES = ["medical", "property", "vehicle", "liability"] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export const CLAIM_STATUS = [
  "ingested", // raw upload landed; extraction pending
  "extracted", // AI/heuristic extraction done; awaiting confidence routing
  "review", // routed to HITL queue
  "approved", // human-approved, committed
  "rejected", // human rejected
] as const;
export type ClaimStatus = (typeof CLAIM_STATUS)[number];

/* -------------------------------------------------------------------------- */
/* Users                                                                      */
/* -------------------------------------------------------------------------- */

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  // NOTE: this template ships demo accounts for role-switching, no real auth.
  password: text("password").notNull(),
  role: text("role").notNull().$type<Role>(),
  displayName: text("display_name").notNull(),
});

export const insertUserSchema = createInsertSchema(users).omit({ id: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Claims                                                                     */
/*                                                                            */
/* The flexible/dynamic data — extracted fields, confidence map, document     */
/* references, audit trail — is stored as JSON text. This mirrors the         */
/* MongoDB design from the spec while keeping us on a single SQLite file.     */
/* -------------------------------------------------------------------------- */

export const claims = sqliteTable("claims", {
  id: integer("id").primaryKey({ autoIncrement: true }),

  // Public-facing identifier (e.g. CLM-2025-000123). Generated server-side.
  claimRef: text("claim_ref").notNull().unique(),

  status: text("status").notNull().$type<ClaimStatus>(),

  // Routing decision made by the controller layer.
  routingPath: text("routing_path").notNull().$type<"fast" | "ai" | "manual">(),

  // Submitter (claimant or adjuster who uploaded).
  submittedBy: text("submitted_by").notNull(),
  submittedRole: text("submitted_role").notNull().$type<Role>(),
  assignedTo: text("assigned_to"), // adjuster username

  // Document metadata (file name, byte size, mime, etc).
  documentName: text("document_name").notNull(),
  documentMime: text("document_mime").notNull(),
  documentSize: integer("document_size").notNull(),
  // Truncated raw text used by the extractor. PDFs/images store a simulated
  // OCR transcription. Capped at ~8KB.
  documentText: text("document_text").notNull(),

  // Extracted, schema-locked fields. Stored as JSON-encoded ExtractedClaim.
  extracted: text("extracted").notNull(), // JSON
  // Per-field confidence map: { field: number 0..1 }.
  confidence: text("confidence").notNull(), // JSON
  // Per-field reason / source hint, surfaced in the HITL UI.
  reasons: text("reasons").notNull(), // JSON
  // Fields that were below threshold or failed validation.
  flaggedFields: text("flagged_fields").notNull(), // JSON string[]

  // Aggregate confidence (min of field confidences) — used for routing & UI.
  overallConfidence: real("overall_confidence").notNull(),

  // Whether the claim auto-committed (no flagged fields) vs went through HITL.
  autoCommitted: integer("auto_committed", { mode: "boolean" }).notNull().default(false),

  // Whether a Groq key was used for this extraction (clean adapter hook).
  extractorEngine: text("extractor_engine").notNull().$type<"heuristic" | "groq">(),

  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type Claim = typeof claims.$inferSelect;
// We don't expose drizzle's insert schema directly; the API constructs claims
// from upload payloads. See `uploadClaimSchema` below.

/* -------------------------------------------------------------------------- */
/* Audit trail                                                                */
/* -------------------------------------------------------------------------- */

export const auditEvents = sqliteTable("audit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  claimId: integer("claim_id").notNull(),
  claimRef: text("claim_ref").notNull(),
  actor: text("actor").notNull(),
  actorRole: text("actor_role").notNull().$type<Role>(),
  action: text("action").notNull(),
  // payload: JSON blob with diff / context.
  payload: text("payload").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const insertAuditEventSchema = createInsertSchema(auditEvents).omit({ id: true });
export type InsertAuditEvent = z.infer<typeof insertAuditEventSchema>;
export type AuditEvent = typeof auditEvents.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Extraction schema (schema-locked output of the extractor)                  */
/* -------------------------------------------------------------------------- */

// Exact-match shape we expect from any extractor (heuristic or LLM).
// `null` is the only allowed "no value" signal — never invent values.
export const extractedClaimSchema = z.object({
  claimant_name: z.string().nullable(),
  policy_number: z.string().nullable(),
  incident_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be ISO YYYY-MM-DD")
    .nullable(),
  claim_value: z.number().nonnegative().nullable(),
  claim_currency: z.enum(["INR", "USD", "EUR", "GBP"]).nullable(),
  claim_type: z.enum(CLAIM_TYPES).nullable(),
  diagnosis_codes: z.array(z.string()).default([]),
  adjuster_notes: z.string().nullable(),
});
export type ExtractedClaim = z.infer<typeof extractedClaimSchema>;

export const REQUIRED_FIELDS = [
  "claimant_name",
  "policy_number",
  "incident_date",
  "claim_value",
  "claim_type",
] as const;
export type RequiredField = (typeof REQUIRED_FIELDS)[number];

export const ALL_FIELDS = [
  ...REQUIRED_FIELDS,
  "claim_currency",
  "diagnosis_codes",
  "adjuster_notes",
] as const;
export type ExtractedField = (typeof ALL_FIELDS)[number];

/* -------------------------------------------------------------------------- */
/* API request schemas                                                        */
/* -------------------------------------------------------------------------- */

export const uploadClaimSchema = z.object({
  documentName: z.string().min(1).max(200),
  documentMime: z.string().default("text/plain"),
  documentSize: z.number().int().nonnegative().default(0),
  documentText: z.string().min(1, "Document text is required").max(20_000),
  claimType: z.enum(CLAIM_TYPES).optional(),
  notes: z.string().max(2000).optional(),
});
export type UploadClaim = z.infer<typeof uploadClaimSchema>;

export const fieldDecisionSchema = z.object({
  field: z.enum(ALL_FIELDS),
  action: z.enum(["approve", "edit", "reject"]),
  // Required when action === "edit".
  newValue: z.unknown().optional(),
  comment: z.string().max(500).optional(),
});
export type FieldDecision = z.infer<typeof fieldDecisionSchema>;

export const commitClaimSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  comment: z.string().max(500).optional(),
});
export type CommitClaim = z.infer<typeof commitClaimSchema>;

/* -------------------------------------------------------------------------- */
/* Hydrated / API response types                                              */
/* -------------------------------------------------------------------------- */

export interface ClaimDTO {
  id: number;
  claimRef: string;
  status: ClaimStatus;
  routingPath: "fast" | "ai" | "manual";
  submittedBy: string;
  submittedRole: Role;
  assignedTo: string | null;
  documentName: string;
  documentMime: string;
  documentSize: number;
  documentText: string;
  extracted: ExtractedClaim;
  confidence: Partial<Record<ExtractedField, number>>;
  reasons: Partial<Record<ExtractedField, string>>;
  flaggedFields: ExtractedField[];
  overallConfidence: number;
  autoCommitted: boolean;
  extractorEngine: "heuristic" | "groq";
  createdAt: number;
  updatedAt: number;
}

export interface AuditEventDTO {
  id: number;
  claimId: number;
  claimRef: string;
  actor: string;
  actorRole: Role;
  action: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface MetricsDTO {
  totals: {
    all: number;
    review: number;
    approved: number;
    rejected: number;
    autoCommitted: number;
  };
  totalPayoutApprovedINR: number;
  averageConfidence: number;
  hitlRate: number; // fraction of claims that hit the HITL queue
  // Confidence distribution histogram (10 buckets 0.0-1.0).
  confidenceHistogram: number[];
  // Last 14 days intake.
  intakeByDay: { date: string; count: number }[];
  byClaimType: { type: ClaimType; count: number }[];
  fieldFlagRates: { field: ExtractedField; rate: number }[];
  recentClaims: ClaimDTO[];
}
