import type { Express, Request, Response } from "express";
import type { Server } from "node:http";
import { z } from "zod";

import {
  ALL_FIELDS,
  CLAIM_TYPES,
  ROLES,
  commitClaimSchema,
  extractedClaimSchema,
  fieldDecisionSchema,
  uploadClaimSchema,
  type ExtractedClaim,
  type ExtractedField,
  type Role,
} from "@shared/schema";
import { storage } from "./storage";
import { CONFIDENCE_THRESHOLD, extractClaim, simulatedOCR } from "./extraction";
import { seedIfEmpty } from "./seed";
import { getGroqModel, hasGroqKey, setGroqApiKey } from "./groqConfig";

/**
 * Demo identity model. The original spec calls for JWT; for the workshop
 * sandbox we use an X-Demo-User header that the frontend sets from a role
 * picker. All write endpoints require the header to identify the actor.
 */
async function requireActor(req: Request, res: Response): Promise<{ username: string; role: Role; displayName: string } | null> {
  const username = (req.header("x-demo-user") || "").trim();
  if (!username) {
    res.status(401).json({ message: "Missing X-Demo-User header" });
    return null;
  }
  const user = await storage.getUserByUsername(username);
  if (!user) {
    res.status(401).json({ message: `Unknown user: ${username}` });
    return null;
  }
  return { username: user.username, role: user.role, displayName: user.displayName };
}

function requireRole(actor: { role: Role }, roles: Role[], res: Response): boolean {
  if (!roles.includes(actor.role)) {
    res.status(403).json({ message: `Forbidden: requires one of ${roles.join(", ")}` });
    return false;
  }
  return true;
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // Seed sample data on first boot.
  try {
    const result = await seedIfEmpty();
    if (result.seeded) {
      // eslint-disable-next-line no-console
      console.log(`[seed] inserted ${result.claims} sample claims`);
    }
  } catch (err) {
    console.error("[seed] failed", err);
  }

  /* ---------------------------------------------------------------------- */
  /* Health + meta                                                          */
  /* ---------------------------------------------------------------------- */

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "insuresync",
      version: "1.0.0",
      extractor: hasGroqKey() ? "groq+heuristic-fallback" : "heuristic",
      confidenceThreshold: CONFIDENCE_THRESHOLD,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/meta", (_req, res) => {
    res.json({
      claimTypes: CLAIM_TYPES,
      roles: ROLES,
      fields: ALL_FIELDS,
      confidenceThreshold: CONFIDENCE_THRESHOLD,
      hasGroq: hasGroqKey(),
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Groq Configuration (UI-based API key input)                           */
  /* ---------------------------------------------------------------------- */

  app.post("/api/config/groq-key", async (req, res) => {
    const schema = z.object({ apiKey: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid API key format" });

    const apiKey = parsed.data.apiKey.trim();

    // Validate the key by making a test request to Groq
    try {
      const testResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "mixtral-8x7b-32768",
          messages: [{ role: "user", content: "test" }],
          temperature: 0,
          max_tokens: 10,
        }),
      });

      if (!testResponse.ok) {
        const errorData = await testResponse.json().catch(() => ({}));
        if (testResponse.status === 401) {
          return res.status(401).json({ message: "Invalid API key - authentication failed" });
        }
        return res.status(400).json({ message: `Groq API error: ${errorData.error?.message || "unknown"}` });
      }

      // Persist key and load into environment for extraction.
      await setGroqApiKey(apiKey);

      res.json({ success: true, message: "Groq API key configured successfully" });
    } catch (err) {
      console.error("[groq-config] validation failed", err);
      res.status(400).json({ message: "Failed to validate Groq API key - check your connection" });
    }
  });

  app.get("/api/config/groq-key", (_req, res) => {
    const hasKey = hasGroqKey();
    res.json({
      configured: hasKey,
      model: getGroqModel(),
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Auth — demo only (role-switch)                                         */
  /* ---------------------------------------------------------------------- */

  app.get("/api/auth/users", async (_req, res) => {
    const users = await storage.listUsers();
    res.json(users.map((u) => ({ username: u.username, role: u.role, displayName: u.displayName })));
  });

  app.post("/api/auth/login", async (req, res) => {
    const schema = z.object({ username: z.string().min(1), password: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const user = await storage.getUserByUsername(parsed.data.username);
    if (!user || user.password !== parsed.data.password) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
    res.json({ username: user.username, role: user.role, displayName: user.displayName });
  });

  app.get("/api/auth/me", async (req, res) => {
    const actor = await requireActor(req, res);
    if (!actor) return;
    res.json(actor);
  });

  /* ---------------------------------------------------------------------- */
  /* Claims                                                                 */
  /* ---------------------------------------------------------------------- */

  app.get("/api/claims", async (req, res) => {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const status = (req.query.status as string | undefined) ?? undefined;
    const q = (req.query.q as string | undefined) ?? undefined;
    const flaggedOnly = req.query.flaggedOnly === "true";
    const filters: any = { q };
    if (status) {
      filters.status = status.includes(",") ? status.split(",") : status;
    }
    if (flaggedOnly) filters.flaggedOnly = true;
    // Claimants only see their own.
    if (actor.role === "claimant") filters.submittedBy = actor.username;
    const list = await storage.listClaims(filters);
    res.json(list);
  });

  app.get("/api/claims/:ref", async (req, res) => {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const claim = await storage.getClaimByRef(req.params.ref);
    if (!claim) return res.status(404).json({ message: "Claim not found" });
    if (actor.role === "claimant" && claim.submittedBy !== actor.username) {
      return res.status(403).json({ message: "Forbidden" });
    }
    res.json(claim);
  });

  app.post("/api/claims", async (req, res, next) => {
    try {
      const actor = await requireActor(req, res);
      if (!actor) return;
      const parsed = uploadClaimSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });

      let documentText = parsed.data.documentText;
      // If MIME suggests an image/PDF and the text body is suspicious, run our
      // simulated OCR fallback so the extractor still has something to work on.
      if (
        (parsed.data.documentMime.startsWith("image/") || parsed.data.documentMime === "application/pdf") &&
        documentText.trim().length < 30
      ) {
        documentText = simulatedOCR(parsed.data.documentName, parsed.data.documentMime, parsed.data.documentSize);
      }

      const result = await extractClaim(documentText, parsed.data.claimType);
      const autoCommit = result.flaggedFields.length === 0 && result.overallConfidence >= CONFIDENCE_THRESHOLD;
      const status = autoCommit ? "approved" : "review";

      // If the actor is an adjuster, auto-assign to themselves.
      const assignedTo = actor.role === "adjuster" ? actor.username : null;

      const claim = await storage.createClaim({
        status,
        routingPath: result.routingPath,
        submittedBy: actor.username,
        submittedRole: actor.role,
        assignedTo,
        documentName: parsed.data.documentName,
        documentMime: parsed.data.documentMime,
        documentSize: parsed.data.documentSize,
        documentText,
        extracted: result.extracted,
        confidence: result.confidence,
        reasons: result.reasons,
        flaggedFields: result.flaggedFields,
        overallConfidence: result.overallConfidence,
        autoCommitted: autoCommit,
        extractorEngine: result.engine,
      });

      await storage.appendAudit({
        claimId: claim.id,
        claimRef: claim.claimRef,
        actor: actor.username,
        actorRole: actor.role,
        action: "claim.ingested",
        payload: {
          engine: result.engine,
          routingPath: result.routingPath,
          documentName: claim.documentName,
          flagged: result.flaggedFields,
          overallConfidence: result.overallConfidence,
        },
      });
      await storage.appendAudit({
        claimId: claim.id,
        claimRef: claim.claimRef,
        actor: "system",
        actorRole: "admin",
        action: autoCommit ? "claim.auto_committed" : "claim.routed_to_review",
        payload: {
          flaggedFields: result.flaggedFields,
          overallConfidence: result.overallConfidence,
        },
      });

      res.status(201).json(claim);
    } catch (err) {
      next(err);
    }
  });

  /* ---------------------------------------------------------------------- */
  /* HITL field-level decisions                                             */
  /* ---------------------------------------------------------------------- */

  app.post("/api/claims/:ref/fields", async (req, res, next) => {
    try {
      const actor = await requireActor(req, res);
      if (!actor) return;
      if (!requireRole(actor, ["adjuster", "admin"], res)) return;
      const parsed = fieldDecisionSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });

      const claim = await storage.getClaimByRef(req.params.ref);
      if (!claim) return res.status(404).json({ message: "Claim not found" });
      if (claim.status === "approved" || claim.status === "rejected") {
        return res.status(409).json({ message: `Cannot edit fields on a ${claim.status} claim` });
      }

      const extracted: ExtractedClaim = { ...claim.extracted };
      const conf = { ...claim.confidence };
      const reasons = { ...claim.reasons };
      const flagged = new Set<ExtractedField>(claim.flaggedFields);
      const before = (extracted as any)[parsed.data.field];

      if (parsed.data.action === "approve") {
        flagged.delete(parsed.data.field);
        conf[parsed.data.field] = 1.0;
        reasons[parsed.data.field] = `Approved by ${actor.username}`;
      } else if (parsed.data.action === "reject") {
        (extracted as any)[parsed.data.field] = parsed.data.field === "diagnosis_codes" ? [] : null;
        flagged.add(parsed.data.field);
        conf[parsed.data.field] = 0;
        reasons[parsed.data.field] = `Rejected by ${actor.username}: ${parsed.data.comment ?? "no value"}`;
      } else if (parsed.data.action === "edit") {
        (extracted as any)[parsed.data.field] = parsed.data.newValue;
        // Re-validate the entire extracted shape after the edit.
        const validation = extractedClaimSchema.safeParse(extracted);
        if (!validation.success) {
          return res.status(400).json({ message: "Edit failed schema validation", errors: validation.error.issues });
        }
        flagged.delete(parsed.data.field);
        conf[parsed.data.field] = 1.0;
        reasons[parsed.data.field] = `Edited by ${actor.username}${parsed.data.comment ? `: ${parsed.data.comment}` : ""}`;
      }

      // Recompute overall confidence as the min of required field confidences.
      const requiredConfs = (["claimant_name", "policy_number", "incident_date", "claim_value", "claim_type"] as ExtractedField[])
        .map((f) => conf[f] ?? 0);
      const overall = Number(Math.min(...requiredConfs).toFixed(3));

      const updated = await storage.updateClaimExtracted(claim.id, {
        extracted,
        confidence: conf,
        reasons,
        flaggedFields: [...flagged],
        overallConfidence: overall,
        status: "review", // stays in review until explicitly committed
        assignedTo: claim.assignedTo ?? actor.username,
      });

      await storage.appendAudit({
        claimId: claim.id,
        claimRef: claim.claimRef,
        actor: actor.username,
        actorRole: actor.role,
        action: `field.${parsed.data.action}`,
        payload: {
          field: parsed.data.field,
          before,
          after: (updated.extracted as any)[parsed.data.field],
          comment: parsed.data.comment ?? null,
        },
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Commit / reject                                                        */
  /* ---------------------------------------------------------------------- */

  app.post("/api/claims/:ref/commit", async (req, res, next) => {
    try {
      const actor = await requireActor(req, res);
      if (!actor) return;
      if (!requireRole(actor, ["adjuster", "admin"], res)) return;
      const parsed = commitClaimSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });

      const claim = await storage.getClaimByRef(req.params.ref);
      if (!claim) return res.status(404).json({ message: "Claim not found" });
      if (claim.status === "approved" || claim.status === "rejected") {
        return res.status(409).json({ message: `Claim already ${claim.status}` });
      }

      if (parsed.data.decision === "approve") {
        if (claim.flaggedFields.length > 0) {
          return res.status(409).json({
            message: "Cannot approve: there are flagged fields awaiting review",
            flaggedFields: claim.flaggedFields,
          });
        }
        const validation = extractedClaimSchema.safeParse(claim.extracted);
        if (!validation.success) {
          return res.status(409).json({ message: "Schema validation failed", errors: validation.error.issues });
        }
      }

      const updated = await storage.updateClaimExtracted(claim.id, {
        status: parsed.data.decision === "approve" ? "approved" : "rejected",
      });
      await storage.appendAudit({
        claimId: claim.id,
        claimRef: claim.claimRef,
        actor: actor.username,
        actorRole: actor.role,
        action: parsed.data.decision === "approve" ? "claim.approved" : "claim.rejected",
        payload: { comment: parsed.data.comment ?? null },
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Audit + metrics                                                        */
  /* ---------------------------------------------------------------------- */

  app.get("/api/audit", async (req, res) => {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const claimRef = req.query.claimRef as string | undefined;
    let claimId: number | undefined;
    if (claimRef) {
      const c = await storage.getClaimByRef(claimRef);
      if (!c) return res.status(404).json({ message: "Claim not found" });
      claimId = c.id;
    }
    const limit = req.query.limit ? Number(req.query.limit) : 200;
    const events = await storage.listAudit(claimId, limit);
    res.json(events);
  });

  app.get("/api/metrics", async (req, res) => {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const scope = actor.role === "claimant" ? actor.username : undefined;
    const metrics = await storage.computeMetrics(scope);
    res.json(metrics);
  });

  /* ---------------------------------------------------------------------- */
  /* Error handler — already in server/index.ts, but keep a final safety    */
  /* net for unhandled paths under /api.                                    */
  /* ---------------------------------------------------------------------- */

  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "Not found" });
  });

  return httpServer;
}

