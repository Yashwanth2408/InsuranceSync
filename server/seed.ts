/**
 * Seeds realistic sample claims and demo users.
 * Idempotent — only seeds when the users table is empty.
 */
import { storage } from "./storage";
import { extractClaim } from "./extraction";
import type { ClaimType, ExtractedField, Role } from "@shared/schema";

interface SampleDoc {
  documentName: string;
  documentMime: string;
  text: string;
  submittedBy: string;
  submittedRole: Role;
  assignedTo?: string;
  claimTypeHint?: ClaimType;
  daysAgo: number;
}

const SAMPLES: SampleDoc[] = [
  {
    documentName: "metro-hospital-claim-9412.txt",
    documentMime: "text/plain",
    text: `METRO MULTI-SPECIALTY HOSPITAL — DISCHARGE & CLAIM SUMMARY

Claimant Name: Aparna Krishnan
Policy Number: POL-IN-58231-2024
Date of Admission: 2025-09-14
Date of Discharge: 2025-09-19
ICD-10: J18.9 with secondary code I10
Total Hospital Bill: INR 2,84,650.00
Adjuster Notes: Pneumonia with hypertension, room-rent within policy sub-limits.`,
    submittedBy: "claimant.aparna",
    submittedRole: "claimant",
    assignedTo: "adjuster.priya",
    daysAgo: 1,
  },
  {
    documentName: "auto-collision-report.txt",
    documentMime: "text/plain",
    text: `STATE TRANSPORT POLICE — INCIDENT REPORT

Insured Name: Rohan Mehta
Policy Number: POL-VH-77104
Date of Incident: 14/03/2025
Vehicle Registration: KA-05-MN-1234
Estimated Repair: ₹ 1,15,200
Adjuster Notes: Rear-end collision, third-party at fault, FIR attached.`,
    submittedBy: "adjuster.priya",
    submittedRole: "adjuster",
    assignedTo: "adjuster.priya",
    claimTypeHint: "vehicle",
    daysAgo: 3,
  },
  {
    documentName: "property-fire-claim.txt",
    documentMime: "text/plain",
    text: `MARSHFIELD ASSESSORS — PROPERTY DAMAGE EVALUATION

Name: Catherine OBrien
Policy Number: POL-PR-44012
Date of Loss: 02 Feb 2025
Premises: 14 Linden Road, Bristol
Estimated Damage: £ 38,750.00
Remarks: Kitchen fire, smoke damage to first floor; awaiting electrical inspection.`,
    submittedBy: "claimant.catherine",
    submittedRole: "claimant",
    assignedTo: "adjuster.daniel",
    daysAgo: 5,
  },
  {
    documentName: "ambiguous-handwritten-scan.txt",
    documentMime: "image/jpeg",
    text: `[Simulated OCR — confidence variable]
Claim form received. handwritten.
Name: M. ?artin (illegible last name)
Policy: possibly 38?1-AC
Incident date: 7/4
Amount: approx 4,20,000
Notes: motor accident, witness statements pending. Document edges torn.`,
    submittedBy: "claimant.unknown",
    submittedRole: "claimant",
    daysAgo: 0,
    claimTypeHint: "vehicle",
  },
  {
    documentName: "liability-third-party.txt",
    documentMime: "text/plain",
    text: `LEGAL NOTICE — THIRD PARTY LIABILITY CLAIM

Claimant Name: Devesh Patel
Policy Number: POL-LB-90021-2025
Date of Incident: 2024-12-08
Claim Amount: USD 12,400.00
Diagnosis: S52.501A
Remarks: Pedestrian injury during loading dock operations; site CCTV available.`,
    submittedBy: "adjuster.daniel",
    submittedRole: "adjuster",
    assignedTo: "adjuster.daniel",
    claimTypeHint: "liability",
    daysAgo: 7,
  },
  {
    documentName: "clean-medical-claim.txt",
    documentMime: "text/plain",
    text: `SUNRISE CLINIC — OUT-PATIENT CLAIM

Patient Name: Lakshmi Iyer
Policy Number: POL-MD-22009-2025
Date of Service: 2025-08-22
Diagnosis Codes: M54.5 J45.40
Claimed Amount: INR 8,400.00
Comments: Routine consultation + diagnostic imaging.`,
    submittedBy: "claimant.lakshmi",
    submittedRole: "claimant",
    assignedTo: "adjuster.priya",
    daysAgo: 2,
  },
  {
    documentName: "bare-amount-only.txt",
    documentMime: "text/plain",
    text: `Internal note — quick filing.
Claimant: T. Singh
Policy number: POL-77711
Amount: 95000
Date of incident: 2025-10-01`,
    submittedBy: "claimant.tsingh",
    submittedRole: "claimant",
    daysAgo: 4,
  },
  {
    documentName: "missing-data-form.txt",
    documentMime: "text/plain",
    text: `Empty intake form. Customer called to say they will email documents later.
No structured fields present.`,
    submittedBy: "claimant.empty",
    submittedRole: "claimant",
    daysAgo: 6,
  },
];

const DEMO_USERS = [
  { username: "admin", password: "demo", role: "admin" as const, displayName: "Operations Admin" },
  { username: "adjuster.priya", password: "demo", role: "adjuster" as const, displayName: "Priya Raghavan" },
  { username: "adjuster.daniel", password: "demo", role: "adjuster" as const, displayName: "Daniel Cole" },
  { username: "claimant.aparna", password: "demo", role: "claimant" as const, displayName: "Aparna Krishnan" },
  { username: "claimant.catherine", password: "demo", role: "claimant" as const, displayName: "Catherine O'Brien" },
  { username: "claimant.lakshmi", password: "demo", role: "claimant" as const, displayName: "Lakshmi Iyer" },
];

export async function seedIfEmpty(): Promise<{ seeded: boolean; claims: number }> {
  const existingUsers = await storage.listUsers();
  if (existingUsers.length > 0) {
    return { seeded: false, claims: 0 };
  }

  for (const u of DEMO_USERS) await storage.createUser(u);

  let inserted = 0;
  for (const sample of SAMPLES) {
    const result = await extractClaim(sample.text, sample.claimTypeHint);
    const status = result.flaggedFields.length === 0 ? "approved" : "review";
    const autoCommitted = result.flaggedFields.length === 0;
    const created = await storage.createClaim({
      status,
      routingPath: result.routingPath,
      submittedBy: sample.submittedBy,
      submittedRole: sample.submittedRole,
      assignedTo: sample.assignedTo ?? null,
      documentName: sample.documentName,
      documentMime: sample.documentMime,
      documentSize: sample.text.length,
      documentText: sample.text,
      extracted: result.extracted,
      confidence: result.confidence,
      reasons: result.reasons,
      flaggedFields: result.flaggedFields,
      overallConfidence: result.overallConfidence,
      autoCommitted,
      extractorEngine: result.engine,
    });

    // Backdate creation/updated timestamps so the dashboard chart has rhythm.
    const ts = Date.now() - sample.daysAgo * 86_400_000;
    (storage as any) /* drizzle direct */;
    const { db } = await import("./storage");
    const { claims } = await import("@shared/schema");
    const { eq } = await import("drizzle-orm");
    db.update(claims)
      .set({ createdAt: ts, updatedAt: ts })
      .where(eq(claims.id, created.id))
      .run();

    await storage.appendAudit({
      claimId: created.id,
      claimRef: created.claimRef,
      actor: sample.submittedBy,
      actorRole: sample.submittedRole,
      action: "claim.ingested",
      payload: { engine: result.engine, routingPath: result.routingPath, flagged: result.flaggedFields },
      createdAt: ts,
    });
    if (autoCommitted) {
      await storage.appendAudit({
        claimId: created.id,
        claimRef: created.claimRef,
        actor: "system",
        actorRole: "admin",
        action: "claim.auto_committed",
        payload: { overallConfidence: result.overallConfidence },
        createdAt: ts + 1000,
      });
    } else {
      await storage.appendAudit({
        claimId: created.id,
        claimRef: created.claimRef,
        actor: "system",
        actorRole: "admin",
        action: "claim.routed_to_review",
        payload: { flaggedFields: result.flaggedFields, overallConfidence: result.overallConfidence },
        createdAt: ts + 1000,
      });
    }
    inserted++;
  }

  return { seeded: true, claims: inserted };
}

void ({} as Partial<Record<ExtractedField, never>>);
