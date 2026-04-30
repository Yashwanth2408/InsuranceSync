/**
 * InsureSync extraction module.
 *
 * Two engines are supported behind a single interface:
 *
 *   1. `heuristic` — deterministic, regex- + keyword-based extractor that runs
 *      with zero external dependencies. This is the default and is what the
 *      bundled tests / seeded sample claims use.
 *
 *   2. `groq`  — schema-locked Groq adapter. Activated automatically when
 *      `GROQ_API_KEY` is set in the environment. Falls back to heuristic on
 *      any failure (network, schema validation, parse error, etc.) so the API
 *      never returns a hallucinated or unstructured value.
 *
 * Both engines must produce an `ExtractedClaim` plus per-field `confidence`
 * and human-readable `reasons`, which the controller layer uses to decide
 * whether to auto-commit or to route the claim to the HITL queue.
 */

import {
  ALL_FIELDS,
  CLAIM_TYPES,
  REQUIRED_FIELDS,
  extractedClaimSchema,
  type ClaimType,
  type ExtractedClaim,
  type ExtractedField,
} from "@shared/schema";

/** Confidence threshold below which a field is forced into HITL review. */
export const CONFIDENCE_THRESHOLD = 0.75;

export interface ExtractionResult {
  extracted: ExtractedClaim;
  confidence: Partial<Record<ExtractedField, number>>;
  reasons: Partial<Record<ExtractedField, string>>;
  flaggedFields: ExtractedField[];
  overallConfidence: number;
  engine: "heuristic" | "groq";
  routingPath: "fast" | "ai" | "manual";
}

/* -------------------------------------------------------------------------- */
/* Public entry point                                                         */
/* -------------------------------------------------------------------------- */

export async function extractClaim(
  documentText: string,
  claimTypeHint?: ClaimType,
): Promise<ExtractionResult> {
  const text = (documentText ?? "").slice(0, 20_000);
  const wantsLLM = Boolean(process.env.GROQ_API_KEY);

  if (wantsLLM) {
    try {
      const result = await extractWithGroq(text, claimTypeHint);
      return finalizeResult(result, "groq", routingPath(text, "ai"));
    } catch (err) {
      // Fail visible: log and degrade to heuristic. Never silently invent.
      // eslint-disable-next-line no-console
      console.warn("[extraction] Groq adapter failed, falling back:", err);
    }
  }

  const heuristic = extractWithHeuristics(text, claimTypeHint);
  return finalizeResult(heuristic, "heuristic", routingPath(text, "heuristic"));
}

function routingPath(text: string, engine: "ai" | "heuristic"): "fast" | "ai" | "manual" {
  // Heuristic considers a doc "structured" if it contains the canonical labels.
  const hasPolicy = /policy\s*(number|no\.?|#)/i.test(text);
  const hasName = /(claimant|insured|patient)\s*name|(?:^|\n)\s*name\s*[:\-]/i.test(text);
  const hasDate = /date\s*of\s*(incident|loss|admission|service|discharge|accident)|incident\s*date|loss\s*date/i.test(text);
  if (hasPolicy && hasName && hasDate) return "fast";
  if (engine === "ai") return "ai";
  return "manual";
}

function finalizeResult(
  partial: Omit<ExtractionResult, "engine" | "routingPath" | "overallConfidence" | "flaggedFields"> & {
    flaggedFields?: ExtractedField[];
  },
  engine: "heuristic" | "groq",
  routing: "fast" | "ai" | "manual",
): ExtractionResult {
  // Validate against the schema so neither engine can return junk.
  const parsed = extractedClaimSchema.safeParse(partial.extracted);
  const extracted: ExtractedClaim = parsed.success
    ? parsed.data
    : {
        claimant_name: null,
        policy_number: null,
        incident_date: null,
        claim_value: null,
        claim_currency: null,
        claim_type: null,
        diagnosis_codes: [],
        adjuster_notes: null,
      };

  // If schema validation failed, mark every required field as flagged with
  // confidence 0 and the validation error as the reason.
  if (!parsed.success) {
    const reasons: Partial<Record<ExtractedField, string>> = {};
    const confidence: Partial<Record<ExtractedField, number>> = {};
    for (const f of ALL_FIELDS) {
      reasons[f] = `Schema validation failed: ${parsed.error.issues[0]?.message ?? "invalid output"}`;
      confidence[f] = 0;
    }
    return {
      extracted,
      confidence,
      reasons,
      flaggedFields: [...ALL_FIELDS],
      overallConfidence: 0,
      engine,
      routingPath: routing,
    };
  }

  // Compute flagged fields: required + below threshold OR null/missing.
  const flagged = new Set<ExtractedField>();
  for (const f of REQUIRED_FIELDS) {
    const val = (extracted as any)[f];
    const conf = partial.confidence[f] ?? 0;
    const isMissing =
      val === null ||
      val === undefined ||
      (Array.isArray(val) && val.length === 0) ||
      (typeof val === "string" && val.trim() === "");
    if (isMissing || conf < CONFIDENCE_THRESHOLD) flagged.add(f);
  }

  // Optional fields below threshold are flagged too — but only if a value was
  // proposed. A confidently-null optional field is fine.
  for (const f of ["claim_currency", "diagnosis_codes", "adjuster_notes"] as ExtractedField[]) {
    const val = (extracted as any)[f];
    const conf = partial.confidence[f];
    if (val !== null && val !== undefined && conf !== undefined && conf < CONFIDENCE_THRESHOLD) {
      flagged.add(f);
    }
  }

  // Overall = lowest confidence among required fields (the weakest link).
  const reqConfs = REQUIRED_FIELDS.map((f) => partial.confidence[f] ?? 0);
  const overall = reqConfs.length ? Math.min(...reqConfs) : 0;

  return {
    extracted,
    confidence: partial.confidence,
    reasons: partial.reasons,
    flaggedFields: [...flagged],
    overallConfidence: Number(overall.toFixed(3)),
    engine,
    routingPath: routing,
  };
}

/* -------------------------------------------------------------------------- */
/* Heuristic / regex extractor                                                */
/* -------------------------------------------------------------------------- */

interface PartialExtraction {
  extracted: ExtractedClaim;
  confidence: Partial<Record<ExtractedField, number>>;
  reasons: Partial<Record<ExtractedField, string>>;
}

export function extractWithHeuristics(
  text: string,
  claimTypeHint?: ClaimType,
): PartialExtraction {
  const out: ExtractedClaim = {
    claimant_name: null,
    policy_number: null,
    incident_date: null,
    claim_value: null,
    claim_currency: null,
    claim_type: claimTypeHint ?? null,
    diagnosis_codes: [],
    adjuster_notes: null,
  };
  const conf: Partial<Record<ExtractedField, number>> = {};
  const reasons: Partial<Record<ExtractedField, string>> = {};

  /* --- claimant_name --- */
  const nameMatch =
    text.match(/(?:claimant|insured|patient|policyholder|name of (?:claimant|insured))\s*(?:name)?\s*[:\-]\s*([A-Z][A-Za-z .'\-]{2,80})/i) ||
    text.match(/(?:^|\n)\s*name\s*[:\-]\s*([A-Z][A-Za-z .'\-]{2,80})/i);
  if (nameMatch) {
    out.claimant_name = cleanLine(nameMatch[1]);
    conf.claimant_name = 0.92;
    reasons.claimant_name = `Matched on label "${nameMatch[0].split(":")[0].trim()}"`;
  } else {
    reasons.claimant_name = "No claimant/insured/name label found in document";
    conf.claimant_name = 0;
  }

  /* --- policy_number --- */
  const policyMatch =
    text.match(/policy\s*(?:number|no\.?|#)\s*[:\-]?\s*([A-Z][A-Z0-9\-\/]{4,30})/i) ||
    text.match(/\b(POL[-\/A-Z0-9]{3,30})/i);
  if (policyMatch) {
    out.policy_number = (policyMatch[1] ?? policyMatch[0]).trim().toUpperCase();
    conf.policy_number = 0.95;
    reasons.policy_number = "Matched policy-number pattern";
  } else {
    reasons.policy_number = "No policy number pattern detected";
    conf.policy_number = 0;
  }

  /* --- incident_date --- */
  const isoDate = text.match(/(?:incident|loss|accident|date of (?:incident|loss|admission|service))[^\n]{0,40}?(\d{4}-\d{2}-\d{2})/i);
  const usDate = text.match(/(?:incident|loss|accident|date of (?:incident|loss|admission|service))[^\n]{0,40}?(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i);
  const monthName = text.match(
    /(?:incident|loss|accident|date of (?:incident|loss|admission|service))[^\n]{0,40}?(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})/i,
  );
  if (isoDate) {
    out.incident_date = isoDate[1];
    conf.incident_date = 0.95;
    reasons.incident_date = "Matched ISO date adjacent to incident label";
  } else if (usDate) {
    const norm = normalizeUsDate(usDate[1]);
    if (norm) {
      out.incident_date = norm;
      conf.incident_date = 0.78;
      reasons.incident_date = "Normalized US/short-form date — verify day/month order";
    } else {
      conf.incident_date = 0.4;
      reasons.incident_date = "Date pattern detected but could not be normalized";
    }
  } else if (monthName) {
    const norm = normalizeMonthName(monthName[1]);
    if (norm) {
      out.incident_date = norm;
      conf.incident_date = 0.88;
      reasons.incident_date = "Parsed month-name date";
    } else {
      conf.incident_date = 0.5;
      reasons.incident_date = "Month-name pattern detected, partial parse";
    }
  } else {
    reasons.incident_date = "No date adjacent to an incident/loss label";
    conf.incident_date = 0;
  }

  /* --- claim_value + currency --- */
  const inrMatch =
    text.match(/(?:claim(?:ed)?|amount|payout|sum insured|total)\s*(?:value|amount)?\s*[:\-]?\s*(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/i) ||
    text.match(/(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const usdMatch = text.match(/(?:claim(?:ed)?|amount|payout|total)\s*(?:value|amount)?\s*[:\-]?\s*(?:USD|US\$|\$)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const eurMatch = text.match(/€\s*([\d,]+(?:\.\d{1,2})?)/);
  const gbpMatch = text.match(/£\s*([\d,]+(?:\.\d{1,2})?)/);
  const bareMatch = text.match(/(?:claim(?:ed)?|amount|payout|total)\s*(?:value|amount)?\s*[:\-]\s*([\d,]+(?:\.\d{1,2})?)/i);
  let valueMatch: { value: number; currency: ExtractedClaim["claim_currency"]; conf: number; reason: string } | null = null;
  if (inrMatch) valueMatch = { value: toNumber(inrMatch[1]), currency: "INR", conf: 0.93, reason: "Matched INR-denominated amount" };
  else if (usdMatch) valueMatch = { value: toNumber(usdMatch[1]), currency: "USD", conf: 0.93, reason: "Matched USD-denominated amount" };
  else if (eurMatch) valueMatch = { value: toNumber(eurMatch[1]), currency: "EUR", conf: 0.92, reason: "Matched EUR-denominated amount" };
  else if (gbpMatch) valueMatch = { value: toNumber(gbpMatch[1]), currency: "GBP", conf: 0.92, reason: "Matched GBP-denominated amount" };
  else if (bareMatch)
    valueMatch = {
      value: toNumber(bareMatch[1]),
      currency: null,
      conf: 0.6,
      reason: "Numeric amount without currency symbol — please verify",
    };
  if (valueMatch && Number.isFinite(valueMatch.value)) {
    out.claim_value = valueMatch.value;
    out.claim_currency = valueMatch.currency;
    conf.claim_value = valueMatch.conf;
    reasons.claim_value = valueMatch.reason;
    if (valueMatch.currency) {
      conf.claim_currency = valueMatch.conf;
      reasons.claim_currency = "Inferred from currency symbol";
    } else {
      conf.claim_currency = 0;
      reasons.claim_currency = "No currency symbol detected";
    }
  } else {
    conf.claim_value = 0;
    reasons.claim_value = "No claim amount detected";
    conf.claim_currency = 0;
    reasons.claim_currency = "No currency symbol detected";
  }

  /* --- claim_type --- */
  if (out.claim_type) {
    conf.claim_type = 0.99;
    reasons.claim_type = "Provided by intake form";
  } else {
    const typeFromText = inferClaimType(text);
    if (typeFromText) {
      out.claim_type = typeFromText.type;
      conf.claim_type = typeFromText.confidence;
      reasons.claim_type = typeFromText.reason;
    } else {
      conf.claim_type = 0;
      reasons.claim_type = "No claim-type keywords matched";
    }
  }

  /* --- diagnosis_codes (ICD-10 style) --- */
  const codes = Array.from(text.matchAll(/\b([A-TV-Z][0-9][0-9AB](?:\.[0-9A-Z]{1,4})?)\b/g)).map((m) => m[1].toUpperCase());
  const dedup = Array.from(new Set(codes)).slice(0, 12);
  if (dedup.length) {
    out.diagnosis_codes = dedup;
    conf.diagnosis_codes = dedup.length >= 2 ? 0.85 : 0.55;
    reasons.diagnosis_codes = `Found ${dedup.length} ICD-10-style code(s)`;
  } else {
    conf.diagnosis_codes = 0;
    reasons.diagnosis_codes = "No ICD-10-style codes detected";
  }

  /* --- adjuster_notes --- */
  const notesMatch = text.match(/(?:adjuster\s*notes|remarks|comments)\s*[:\-]\s*([^\n]{6,400})/i);
  if (notesMatch) {
    out.adjuster_notes = cleanLine(notesMatch[1]);
    conf.adjuster_notes = 0.8;
    reasons.adjuster_notes = "Extracted from adjuster-notes/remarks block";
  } else {
    conf.adjuster_notes = 0;
    reasons.adjuster_notes = "No adjuster-notes block detected";
  }

  return { extracted: out, confidence: conf, reasons };
}

function inferClaimType(text: string): { type: ClaimType; confidence: number; reason: string } | null {
  const lc = text.toLowerCase();
  const scores: Record<ClaimType, number> = { medical: 0, property: 0, vehicle: 0, liability: 0 };
  // Distinct, high-signal medical keywords
  if (/\b(hospital|clinic|patient|admission|discharge|prescription|surgery)\b/.test(lc)) scores.medical += 2;
  if (/\b(diagnos|medical|out-?patient|in-?patient)\b/.test(lc)) scores.medical += 2;
  if (/\bicd[- ]?10\b/.test(lc)) scores.medical += 3; // very specific
  // Property
  if (/\b(roof|fire|flood|building|water\s*damage|property|premises|smoke\s*damage|burst\s*pipe)\b/.test(lc))
    scores.property += 2;
  if (/\bproperty\s*damage\b/.test(lc)) scores.property += 2;
  // Vehicle
  if (/\b(vehicle|automobile|registration|driver|police\s*report|rto|vin|number\s*plate|collision|fir)\b/.test(lc))
    scores.vehicle += 2;
  if (/\b(motor\s*accident|car\s*accident)\b/.test(lc)) scores.vehicle += 3;
  // Liability
  if (/\b(third\s*party|liability|negligence)\b/.test(lc)) scores.liability += 3;
  if (/\b(injury\s*to|pedestrian)\b/.test(lc)) scores.liability += 2;
  const best = (Object.entries(scores) as [ClaimType, number][]).sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] > 0) {
    const confidence = best[1] >= 5 ? 0.92 : best[1] >= 3 ? 0.8 : 0.6;
    return { type: best[0], confidence, reason: `Keyword score ${best[1]} for "${best[0]}"` };
  }
  return null;
}

function cleanLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function toNumber(s: string): number {
  return Number(s.replace(/[, ]/g, ""));
}

function normalizeUsDate(s: string): string | null {
  const parts = s.split(/[\/\-]/).map((p) => p.trim());
  if (parts.length !== 3) return null;
  let [a, b, c] = parts;
  if (c.length === 2) c = (Number(c) > 50 ? "19" : "20") + c;
  // Ambiguous mm/dd vs dd/mm; assume dd/mm if first part > 12.
  const first = Number(a);
  const second = Number(b);
  let day: number, month: number;
  if (first > 12) {
    day = first;
    month = second;
  } else if (second > 12) {
    month = first;
    day = second;
  } else {
    // Default to dd/mm/yyyy (Indian convention, matches the spec).
    day = first;
    month = second;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const yr = Number(c);
  return `${yr.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

function normalizeMonthName(s: string): string | null {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const m = s.match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (!m) return null;
  const day = Number(m[1]);
  const monthIdx = months.indexOf(m[2].slice(0, 3).toLowerCase());
  const year = Number(m[3]);
  if (monthIdx < 0) return null;
  return `${year}-${(monthIdx + 1).toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* Groq adapter (only runs if GROQ_API_KEY is set)                           */
/*                                                                            */
/* This is intentionally framework-light: a single fetch call to the Groq     */
/* Chat Completions endpoint. The output is validated against                */
/* `extractedClaimSchema` before it is returned, so any hallucinated extra    */
/* keys or malformed values are rejected.                                     */
/* -------------------------------------------------------------------------- */

async function extractWithGroq(
  text: string,
  claimTypeHint?: ClaimType,
): Promise<PartialExtraction> {
  const apiKey = process.env.GROQ_API_KEY!;
  const model = process.env.GROQ_MODEL ?? "mixtral-8x7b-32768";
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(text, claimTypeHint);

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`Groq HTTP ${response.status}: ${await response.text()}`);
  }
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = json.choices?.[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(raw) as Record<string, unknown>;

  const ext = extractedClaimSchema.parse({
    claimant_name: parsed.claimant_name ?? null,
    policy_number: parsed.policy_number ?? null,
    incident_date: parsed.incident_date ?? null,
    claim_value: parsed.claim_value ?? null,
    claim_currency: parsed.claim_currency ?? null,
    claim_type: parsed.claim_type ?? claimTypeHint ?? null,
    diagnosis_codes: Array.isArray(parsed.diagnosis_codes) ? (parsed.diagnosis_codes as string[]) : [],
    adjuster_notes: parsed.adjuster_notes ?? null,
  });

  const _confidence = (parsed._confidence as Record<string, number>) ?? {};
  const _reasons = (parsed._reasons as Record<string, string>) ?? {};
  const confidence: Partial<Record<ExtractedField, number>> = {};
  const reasons: Partial<Record<ExtractedField, string>> = {};
  for (const f of ALL_FIELDS) {
    confidence[f] = clamp01(Number(_confidence[f] ?? 0));
    reasons[f] = (_reasons[f] as string) ?? "Groq extraction";
  }
  return { extracted: ext, confidence, reasons };
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function buildSystemPrompt(): string {
  return `You are InsureSync's schema-locked extraction service.
Return STRICT JSON that matches this exact shape and NOTHING else:
{
  "claimant_name": string | null,
  "policy_number": string | null,
  "incident_date": "YYYY-MM-DD" | null,
  "claim_value": number | null,
  "claim_currency": "INR" | "USD" | "EUR" | "GBP" | null,
  "claim_type": "medical" | "property" | "vehicle" | "liability" | null,
  "diagnosis_codes": string[],
  "adjuster_notes": string | null,
  "_confidence": { "<field>": 0..1 },
  "_reasons": { "<field>": "short human reason" }
}
Rules:
1. NEVER invent values. If a field is unclear, return null and confidence < 0.5.
2. NEVER add fields outside the schema.
3. Dates must be ISO YYYY-MM-DD.
4. Currency values must be plain numbers without commas/symbols.
5. Confidence reflects YOUR certainty given the source text; mark ambiguous fields below 0.75 so they trigger HITL review.`;
}

function buildUserPrompt(text: string, claimTypeHint?: ClaimType): string {
  const hint = claimTypeHint ? `Claim type hint from intake form: ${claimTypeHint}.\n` : "";
  return `${hint}Extract the schema-locked fields from the document below.

DOCUMENT:
"""
${text}
"""`;
}

/* -------------------------------------------------------------------------- */
/* Simulated OCR fallback for binary uploads                                  */
/* -------------------------------------------------------------------------- */

/**
 * For non-text uploads we don't actually OCR (no Tesseract dependency).
 * Instead we return a deterministic, traceable transcription stub that
 * downstream UI/extraction can still operate on. The intake form lets users
 * paste real document text alongside metadata, which is the recommended path.
 */
export function simulatedOCR(filename: string, mime: string, sizeBytes: number): string {
  return [
    `[InsureSync simulated OCR transcript]`,
    `Source file: ${filename} (${mime}, ${sizeBytes} bytes)`,
    `OCR engine: heuristic-stub-v1 (no Tesseract dependency in this build)`,
    ``,
    `>>> Document body could not be parsed automatically. Please paste the`,
    `>>> document text into the intake form so the extractor can run.`,
  ].join("\n");
}
