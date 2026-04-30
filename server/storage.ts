import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { and, desc, eq, gte, sql } from "drizzle-orm";

import {
  ALL_FIELDS,
  auditEvents,
  claims,
  users,
  type AuditEvent,
  type AuditEventDTO,
  type Claim,
  type ClaimDTO,
  type ClaimStatus,
  type ClaimType,
  type ExtractedClaim,
  type ExtractedField,
  type InsertUser,
  type MetricsDTO,
  type Role,
  type User,
} from "@shared/schema";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite);

/* -------------------------------------------------------------------------- */
/* Migrations (lightweight — we control the schema)                           */
/* -------------------------------------------------------------------------- */

function ensureSchema() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      display_name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_ref TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      routing_path TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      submitted_role TEXT NOT NULL,
      assigned_to TEXT,
      document_name TEXT NOT NULL,
      document_mime TEXT NOT NULL,
      document_size INTEGER NOT NULL,
      document_text TEXT NOT NULL,
      extracted TEXT NOT NULL,
      confidence TEXT NOT NULL,
      reasons TEXT NOT NULL,
      flagged_fields TEXT NOT NULL,
      overall_confidence REAL NOT NULL,
      auto_committed INTEGER NOT NULL DEFAULT 0,
      extractor_engine TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      claim_id INTEGER NOT NULL,
      claim_ref TEXT NOT NULL,
      actor TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
}
ensureSchema();

/* -------------------------------------------------------------------------- */
/* Storage interface                                                          */
/* -------------------------------------------------------------------------- */

export interface IStorage {
  // Users
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  listUsers(): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;

  // Claims
  createClaim(input: NewClaimInput): Promise<ClaimDTO>;
  getClaimById(id: number): Promise<ClaimDTO | undefined>;
  getClaimByRef(ref: string): Promise<ClaimDTO | undefined>;
  listClaims(filters?: ListClaimsFilters): Promise<ClaimDTO[]>;
  updateClaimExtracted(
    id: number,
    patch: Partial<{
      extracted: ExtractedClaim;
      confidence: Partial<Record<ExtractedField, number>>;
      reasons: Partial<Record<ExtractedField, string>>;
      flaggedFields: ExtractedField[];
      overallConfidence: number;
      status: ClaimStatus;
      autoCommitted: boolean;
      assignedTo: string | null;
    }>,
  ): Promise<ClaimDTO>;

  // Audit
  appendAudit(event: AppendAuditInput): Promise<AuditEventDTO>;
  listAudit(claimId?: number, limit?: number): Promise<AuditEventDTO[]>;

  // Metrics
  computeMetrics(submittedBy?: string): Promise<MetricsDTO>;

  // Maintenance
  nextClaimRef(): string;
}

export interface AppendAuditInput {
  claimId: number;
  claimRef: string;
  actor: string;
  actorRole: Role;
  action: string;
  payload: unknown;
  createdAt?: number;
}

export interface NewClaimInput {
  claimRef?: string;
  status: ClaimStatus;
  routingPath: "fast" | "ai" | "manual";
  submittedBy: string;
  submittedRole: Role;
  assignedTo?: string | null;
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
}

export interface ListClaimsFilters {
  status?: ClaimStatus | ClaimStatus[];
  submittedBy?: string;
  submittedRole?: Role;
  assignedTo?: string;
  q?: string;
  limit?: number;
  flaggedOnly?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Implementation                                                             */
/* -------------------------------------------------------------------------- */

export class DatabaseStorage implements IStorage {
  /* Users ---------------------------------------------------------------- */

  async getUser(id: number): Promise<User | undefined> {
    return db.select().from(users).where(eq(users.id, id)).get();
  }
  async getUserByUsername(username: string): Promise<User | undefined> {
    return db.select().from(users).where(eq(users.username, username)).get();
  }
  async listUsers(): Promise<User[]> {
    return db.select().from(users).all();
  }
  async createUser(insertUser: InsertUser): Promise<User> {
    return db.insert(users).values(insertUser as any).returning().get();
  }

  /* Claims --------------------------------------------------------------- */

  async createClaim(input: NewClaimInput): Promise<ClaimDTO> {
    const now = Date.now();
    const claimRef = input.claimRef ?? this.nextClaimRef();
    const row = db
      .insert(claims)
      .values({
        claimRef,
        status: input.status,
        routingPath: input.routingPath,
        submittedBy: input.submittedBy,
        submittedRole: input.submittedRole,
        assignedTo: input.assignedTo ?? null,
        documentName: input.documentName,
        documentMime: input.documentMime,
        documentSize: input.documentSize,
        documentText: input.documentText,
        extracted: JSON.stringify(input.extracted),
        confidence: JSON.stringify(input.confidence),
        reasons: JSON.stringify(input.reasons),
        flaggedFields: JSON.stringify(input.flaggedFields),
        overallConfidence: input.overallConfidence,
        autoCommitted: input.autoCommitted,
        extractorEngine: input.extractorEngine,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    return rowToDTO(row);
  }

  async getClaimById(id: number): Promise<ClaimDTO | undefined> {
    const row = db.select().from(claims).where(eq(claims.id, id)).get();
    return row ? rowToDTO(row) : undefined;
  }
  async getClaimByRef(ref: string): Promise<ClaimDTO | undefined> {
    const row = db.select().from(claims).where(eq(claims.claimRef, ref)).get();
    return row ? rowToDTO(row) : undefined;
  }

  async listClaims(filters: ListClaimsFilters = {}): Promise<ClaimDTO[]> {
    const where = [] as any[];
    if (filters.status) {
      const arr = Array.isArray(filters.status) ? filters.status : [filters.status];
      where.push(sql`${claims.status} IN (${sql.join(arr.map((s) => sql`${s}`), sql`, `)})`);
    }
    if (filters.submittedBy) where.push(eq(claims.submittedBy, filters.submittedBy));
    if (filters.submittedRole) where.push(eq(claims.submittedRole, filters.submittedRole));
    if (filters.assignedTo) where.push(eq(claims.assignedTo, filters.assignedTo));
    if (filters.q) {
      const q = `%${filters.q}%`;
      where.push(sql`(${claims.claimRef} LIKE ${q} OR ${claims.documentName} LIKE ${q} OR ${claims.submittedBy} LIKE ${q})`);
    }
    let query = db.select().from(claims).$dynamic();
    if (where.length) query = query.where(and(...where));
    query = query.orderBy(desc(claims.createdAt));
    if (filters.limit) query = query.limit(filters.limit);
    const rows = query.all();
    let dtos = rows.map(rowToDTO);
    if (filters.flaggedOnly) dtos = dtos.filter((c) => c.flaggedFields.length > 0);
    return dtos;
  }

  async updateClaimExtracted(
    id: number,
    patch: Parameters<IStorage["updateClaimExtracted"]>[1],
  ): Promise<ClaimDTO> {
    const update: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.extracted) update.extracted = JSON.stringify(patch.extracted);
    if (patch.confidence) update.confidence = JSON.stringify(patch.confidence);
    if (patch.reasons) update.reasons = JSON.stringify(patch.reasons);
    if (patch.flaggedFields) update.flaggedFields = JSON.stringify(patch.flaggedFields);
    if (patch.overallConfidence !== undefined) update.overallConfidence = patch.overallConfidence;
    if (patch.status) update.status = patch.status;
    if (patch.autoCommitted !== undefined) update.autoCommitted = patch.autoCommitted;
    if (patch.assignedTo !== undefined) update.assignedTo = patch.assignedTo;
    const row = db.update(claims).set(update as any).where(eq(claims.id, id)).returning().get();
    return rowToDTO(row);
  }

  /* Audit ---------------------------------------------------------------- */

  async appendAudit(event: AppendAuditInput): Promise<AuditEventDTO> {
    const row = db
      .insert(auditEvents)
      .values({
        claimId: event.claimId,
        claimRef: event.claimRef,
        actor: event.actor,
        actorRole: event.actorRole,
        action: event.action,
        payload: typeof event.payload === "string" ? event.payload : JSON.stringify(event.payload ?? {}),
        createdAt: event.createdAt ?? Date.now(),
      })
      .returning()
      .get();
    return auditRowToDTO(row);
  }

  async listAudit(claimId?: number, limit = 200): Promise<AuditEventDTO[]> {
    let query = db.select().from(auditEvents).$dynamic();
    if (claimId !== undefined) query = query.where(eq(auditEvents.claimId, claimId));
    query = query.orderBy(desc(auditEvents.createdAt)).limit(limit);
    return query.all().map(auditRowToDTO);
  }

  /* Metrics -------------------------------------------------------------- */

  async computeMetrics(submittedBy?: string): Promise<MetricsDTO> {
    const all = ((await this.listClaims()) as ClaimDTO[]).filter((c) =>
      submittedBy ? c.submittedBy === submittedBy : true,
    );
    const review = all.filter((c) => c.status === "review");
    const approved = all.filter((c) => c.status === "approved");
    const rejected = all.filter((c) => c.status === "rejected");
    const auto = all.filter((c) => c.autoCommitted);

    const approvedINR = approved
      .filter((c) => c.extracted.claim_currency === "INR" && typeof c.extracted.claim_value === "number")
      .reduce((sum, c) => sum + (c.extracted.claim_value as number), 0);

    const avgConf =
      all.length === 0
        ? 0
        : Number(
            (all.reduce((s, c) => s + c.overallConfidence, 0) / all.length).toFixed(3),
          );

    const hitlRate =
      all.length === 0
        ? 0
        : Number((all.filter((c) => !c.autoCommitted).length / all.length).toFixed(3));

    const buckets = new Array(10).fill(0);
    for (const c of all) {
      const idx = Math.min(9, Math.max(0, Math.floor(c.overallConfidence * 10)));
      buckets[idx] += 1;
    }

    // Last 14 days intake
    const days = 14;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));
    const intake: { date: string; count: number }[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const count = all.filter((c) => new Date(c.createdAt).toISOString().slice(0, 10) === iso).length;
      intake.push({ date: iso, count });
    }

    const byTypeMap: Record<ClaimType, number> = { medical: 0, property: 0, vehicle: 0, liability: 0 };
    for (const c of all) {
      if (c.extracted.claim_type) byTypeMap[c.extracted.claim_type] += 1;
    }
    const byClaimType = (Object.entries(byTypeMap) as [ClaimType, number][]).map(([type, count]) => ({ type, count }));

    const fieldFlagCounts: Partial<Record<ExtractedField, number>> = {};
    for (const c of all) {
      for (const f of c.flaggedFields) fieldFlagCounts[f] = (fieldFlagCounts[f] ?? 0) + 1;
    }
    const fieldFlagRates = (ALL_FIELDS as readonly ExtractedField[]).map((field) => ({
      field,
      rate: all.length === 0 ? 0 : Number(((fieldFlagCounts[field] ?? 0) / all.length).toFixed(3)),
    }));

    const recentClaims = all.slice(0, 6);

    return {
      totals: {
        all: all.length,
        review: review.length,
        approved: approved.length,
        rejected: rejected.length,
        autoCommitted: auto.length,
      },
      totalPayoutApprovedINR: Math.round(approvedINR),
      averageConfidence: avgConf,
      hitlRate,
      confidenceHistogram: buckets,
      intakeByDay: intake,
      byClaimType,
      fieldFlagRates,
      recentClaims,
    };
  }

  /* Helpers -------------------------------------------------------------- */

  nextClaimRef(): string {
    const year = new Date().getFullYear();
    // Get max numeric suffix for current year.
    const rows = db
      .select({ ref: claims.claimRef })
      .from(claims)
      .where(sql`${claims.claimRef} LIKE ${`CLM-${year}-%`}`)
      .all();
    let max = 0;
    for (const r of rows) {
      const m = r.ref.match(/^CLM-\d{4}-(\d+)$/);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `CLM-${year}-${(max + 1).toString().padStart(6, "0")}`;
  }
}

export const storage: IStorage = new DatabaseStorage();

/* -------------------------------------------------------------------------- */
/* Row mappers                                                                */
/* -------------------------------------------------------------------------- */

function rowToDTO(row: Claim): ClaimDTO {
  return {
    id: row.id,
    claimRef: row.claimRef,
    status: row.status,
    routingPath: row.routingPath,
    submittedBy: row.submittedBy,
    submittedRole: row.submittedRole,
    assignedTo: row.assignedTo ?? null,
    documentName: row.documentName,
    documentMime: row.documentMime,
    documentSize: row.documentSize,
    documentText: row.documentText,
    extracted: safeJSON(row.extracted, defaultExtracted()),
    confidence: safeJSON(row.confidence, {}),
    reasons: safeJSON(row.reasons, {}),
    flaggedFields: safeJSON<ExtractedField[]>(row.flaggedFields, []),
    overallConfidence: row.overallConfidence,
    autoCommitted: Boolean(row.autoCommitted),
    extractorEngine: row.extractorEngine,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function auditRowToDTO(row: AuditEvent): AuditEventDTO {
  return {
    id: row.id,
    claimId: row.claimId,
    claimRef: row.claimRef,
    actor: row.actor,
    actorRole: row.actorRole,
    action: row.action,
    payload: safeJSON<Record<string, unknown>>(row.payload, {}),
    createdAt: row.createdAt,
  };
}

function safeJSON<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function defaultExtracted(): ExtractedClaim {
  return {
    claimant_name: null,
    policy_number: null,
    incident_date: null,
    claim_value: null,
    claim_currency: null,
    claim_type: null,
    diagnosis_codes: [],
    adjuster_notes: null,
  };
}

void gte;
