/**
 * Lightweight test harness for the extraction module.
 *
 * Runs as: `npm run test`
 * No test framework — keeps the dev surface tiny and dependency-free.
 */
import { extractClaim, extractWithHeuristics, CONFIDENCE_THRESHOLD } from "../server/extraction";
import { extractedClaimSchema, ALL_FIELDS, REQUIRED_FIELDS } from "../shared/schema";

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    pass++;
    console.log(`  \u2713 ${name}`);
  } else {
    fail++;
    failures.push(`${name}${detail ? `\n      ${detail}` : ""}`);
    console.log(`  \u2717 ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  console.log("\n== schema sanity ==");
  check(
    "schema rejects bad incident_date",
    !extractedClaimSchema.safeParse({
      claimant_name: "x",
      policy_number: "y",
      incident_date: "13/13/2025",
      claim_value: 1,
      claim_currency: "INR",
      claim_type: "medical",
      diagnosis_codes: [],
      adjuster_notes: null,
    }).success,
  );
  check(
    "schema accepts ISO date + null optionals",
    extractedClaimSchema.safeParse({
      claimant_name: "x",
      policy_number: "y",
      incident_date: "2025-01-02",
      claim_value: 1,
      claim_currency: "INR",
      claim_type: "medical",
      diagnosis_codes: [],
      adjuster_notes: null,
    }).success,
  );
  check("REQUIRED_FIELDS subset of ALL_FIELDS", REQUIRED_FIELDS.every((f) => ALL_FIELDS.includes(f as any)));

  console.log("\n== heuristic extraction: clean structured doc ==");
  const clean = await extractClaim(
    `METRO HOSPITAL CLAIM
Claimant Name: Aparna Krishnan
Policy Number: POL-IN-58231-2024
Date of Admission: 2025-09-14
ICD-10: J18.9 with secondary I10
Total Hospital Bill: INR 2,84,650.00
Adjuster Notes: pneumonia + hypertension`,
  );
  check("clean doc — engine is heuristic (no API key)", clean.engine === "heuristic");
  check("clean doc — extracted claimant", clean.extracted.claimant_name === "Aparna Krishnan");
  check("clean doc — policy", clean.extracted.policy_number === "POL-IN-58231-2024");
  check("clean doc — incident date ISO", clean.extracted.incident_date === "2025-09-14");
  check("clean doc — claim_value 284650", clean.extracted.claim_value === 284650);
  check("clean doc — currency INR", clean.extracted.claim_currency === "INR");
  check("clean doc — diagnosis_codes incl. J18.9", clean.extracted.diagnosis_codes.includes("J18.9"));
  check(
    "clean doc — claim_type inferred (medical)",
    clean.extracted.claim_type === "medical",
  );
  check(
    "clean doc — overall confidence above threshold",
    clean.overallConfidence >= CONFIDENCE_THRESHOLD,
    `overallConfidence=${clean.overallConfidence}`,
  );
  check("clean doc — zero flagged required fields", clean.flaggedFields.filter((f) => REQUIRED_FIELDS.includes(f as any)).length === 0);
  check("clean doc — routing fast", clean.routingPath === "fast");

  console.log("\n== heuristic extraction: ambiguous handwritten doc ==");
  const messy = await extractClaim(
    `[OCR partial]
Name: M. ?artin (illegible)
Policy: 38?1-AC
Incident date: 7/4
Amount: 4,20,000
Notes: motor accident, unclear`,
    "vehicle",
  );
  check("messy doc — claim_type came from hint", messy.extracted.claim_type === "vehicle");
  check(
    "messy doc — flaggedFields contains some required field",
    messy.flaggedFields.length > 0,
  );

  console.log("\n== heuristic extraction: empty doc ==");
  const empty = await extractClaim("totally unrelated text with no fields");
  check("empty — overall confidence is 0", empty.overallConfidence === 0);
  check(
    "empty — every required field is flagged",
    REQUIRED_FIELDS.every((f) => empty.flaggedFields.includes(f as any)),
  );

  console.log("\n== heuristic extraction: USD claim ==");
  const usd = await extractClaim(
    `Liability claim. Claimant Name: John Doe
Policy Number: POL-LB-90021
Date of Incident: 2024-12-08
Claim Amount: USD 12,400.00`,
  );
  check("USD doc — currency USD", usd.extracted.claim_currency === "USD");
  check("USD doc — value 12400", usd.extracted.claim_value === 12400);

  console.log("\n== heuristic extraction: confidence below threshold for bare amount ==");
  const bare = extractWithHeuristics("Claim Amount: 95000\nPolicy Number: POL-77711\nIncident date: 2025-10-01\nName: Test User");
  check("bare amount — currency confidence < threshold", (bare.confidence.claim_currency ?? 1) < CONFIDENCE_THRESHOLD);

  console.log("\n== summary ==");
  console.log(`  ${pass} passed, ${fail} failed`);
  if (fail > 0) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
