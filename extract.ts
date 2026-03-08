#!/usr/bin/env tsx
// ============================================================
// extract.ts — LinkedIn Post → Cold Email Campaign
//
// Usage:
//   npx tsx extract.ts --post "https://linkedin.com/..." --instantly-campaign CAMPAIGN_ID
//   npx tsx extract.ts --csv ./posts.csv --instantly-campaign CAMPAIGN_ID
// ============================================================

import "dotenv/config";
import { Command } from "commander";
import { parse as csvParse } from "csv-parse/sync";
import { stringify as csvStringify } from "csv-stringify/sync";
import { readFileSync, writeFileSync } from "fs";
import {
  extractEngagers,
  enrichAll,
  verifyEmails,
  addLeadsToInstantly,
  type Engager,
  type EnrichedContact,
  type VerifiedContact,
} from "./apis.js";

// ---- env validation ----------------------------------------

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

// ---- CSV helpers -------------------------------------------

function readPostsFromCsv(filePath: string): string[] {
  const content = readFileSync(filePath, "utf-8");
  const records = csvParse(content, { columns: true, skip_empty_lines: true }) as Record<string, string>[];
  return records
    .map((r) => r.post_url || r.url || r.postUrl || Object.values(r)[0])
    .filter(Boolean);
}

function saveLeadsCsv(
  filePath: string,
  contacts: VerifiedContact[]
): void {
  const rows = contacts.map((c) => ({
    email: c.email,
    first_name: c.firstName,
    last_name: c.lastName,
    full_name: c.fullName,
    company: c.company,
    title: c.title,
    headline: c.headline,
    linkedin_url: c.linkedinUrl,
    verification_status: c.verificationStatus,
  }));
  const csv = csvStringify(rows, { header: true });
  writeFileSync(filePath, csv, "utf-8");
}

// ---- pipeline for a single post URL -----------------------

async function processPost(
  postUrl: string,
  phantomId: string | undefined,
  keys: {
    phantombuster: string;
    apollo: string;
    millionverifier: string;
    instantly: string;
  }
): Promise<{
  engagers: Engager[];
  enriched: EnrichedContact[];
  verified: VerifiedContact[];
}> {
  // Step 1: Extract engagers via PhantomBuster
  console.log(`\n[1/4] Extracting engagers from LinkedIn post...`);
  const engagers = await extractEngagers(keys.phantombuster, postUrl, phantomId);
  console.log(`  → ${engagers.length} engagers extracted`);

  if (engagers.length === 0) {
    return { engagers: [], enriched: [], verified: [] };
  }

  // Step 2: Enrich each person via Apollo
  console.log(`\n[2/4] Enriching contacts via Apollo (${engagers.length} people)...`);
  const enriched = await enrichAll(keys.apollo, engagers);
  console.log(`  → ${enriched.length} emails found (${engagers.length - enriched.length} skipped)`);

  if (enriched.length === 0) {
    return { engagers, enriched: [], verified: [] };
  }

  // Step 3: Verify emails via MillionVerifier
  console.log(`\n[3/4] Verifying ${enriched.length} emails via MillionVerifier...`);
  const verified = await verifyEmails(keys.millionverifier, enriched);
  const dropped = enriched.length - verified.length;
  console.log(`  → ${verified.length} valid (${dropped} dropped as invalid/risky)`);

  return { engagers, enriched, verified };
}

// ---- main --------------------------------------------------

async function main() {
  const program = new Command()
    .name("extract")
    .description("LinkedIn post engagement → Instantly cold email campaign")
    .option("--post <url>", "Single LinkedIn post URL")
    .option("--csv <path>", "CSV file with post_url column")
    .option("--instantly-campaign <id>", "Instantly campaign ID to add leads to")
    .option("--phantom-id <id>", "PhantomBuster phantom ID (auto-detected if omitted)")
    .option("--output <path>", "Save enriched leads to CSV (e.g. --output ./leads.csv)")
    .option("--skip-verify", "Skip MillionVerifier step")
    .option("--skip-instantly", "Skip adding leads to Instantly (dry run)")
    .parse(process.argv);

  const opts = program.opts<{
    post?: string;
    csv?: string;
    instantlyCampaign?: string;
    phantomId?: string;
    output?: string;
    skipVerify?: boolean;
    skipInstantly?: boolean;
  }>();

  // Validate required flags
  if (!opts.post && !opts.csv) {
    console.error("Error: provide either --post <url> or --csv <path>");
    process.exit(1);
  }
  if (!opts.instantlyCampaign && !opts.skipInstantly) {
    console.error("Error: provide --instantly-campaign <id> (or use --skip-instantly for a dry run)");
    process.exit(1);
  }

  // Load API keys from env
  const keys = {
    phantombuster: requireEnv("PHANTOMBUSTER_API_KEY"),
    apollo: requireEnv("APOLLO_API_KEY"),
    millionverifier: requireEnv("MILLIONVERIFIER_API_KEY"),
    instantly: requireEnv("INSTANTLY_API_KEY"),
  };

  // Collect post URLs
  const postUrls: string[] = opts.post
    ? [opts.post]
    : readPostsFromCsv(opts.csv!);

  if (postUrls.length === 0) {
    console.error("No post URLs found. Check your --post or --csv input.");
    process.exit(1);
  }

  console.log(`\n====================================================`);
  console.log(` LinkedIn → Instantly Pipeline`);
  console.log(`====================================================`);
  console.log(` Posts to process : ${postUrls.length}`);
  console.log(` Campaign ID      : ${opts.instantlyCampaign || "(dry run)"}`);
  console.log(`====================================================`);

  // Aggregate results across all posts
  let totalEngagers = 0;
  let totalEnriched = 0;
  const allVerified: VerifiedContact[] = [];

  for (let i = 0; i < postUrls.length; i++) {
    const url = postUrls[i];
    console.log(`\n--- Post ${i + 1}/${postUrls.length} ---`);
    console.log(url);

    const { engagers, enriched, verified } = await processPost(
      url,
      opts.phantomId,
      keys
    );

    totalEngagers += engagers.length;
    totalEnriched += enriched.length;

    // De-duplicate by email across posts
    const existingEmails = new Set(allVerified.map((c) => c.email.toLowerCase()));
    const newVerified = opts.skipVerify
      ? enriched.map((c) => ({ ...c, verificationStatus: "skipped" }))
      : verified;

    for (const c of newVerified) {
      if (!existingEmails.has(c.email.toLowerCase())) {
        allVerified.push(c);
        existingEmails.add(c.email.toLowerCase());
      }
    }
  }

  // Step 4: Add to Instantly
  let leadsAdded = 0;
  if (!opts.skipInstantly && opts.instantlyCampaign && allVerified.length > 0) {
    console.log(`\n[4/4] Adding ${allVerified.length} verified leads to Instantly campaign...`);
    leadsAdded = await addLeadsToInstantly(
      keys.instantly,
      opts.instantlyCampaign,
      allVerified
    );
    console.log(`  → ${leadsAdded} leads added`);
  } else if (opts.skipInstantly) {
    console.log(`\n[4/4] Skipping Instantly (--skip-instantly flag set)`);
  }

  // Optional CSV output
  if (opts.output && allVerified.length > 0) {
    saveLeadsCsv(opts.output, allVerified);
    console.log(`\n  Saved ${allVerified.length} leads to ${opts.output}`);
  }

  // Summary
  console.log(`\n====================================================`);
  console.log(` Pipeline Summary`);
  console.log(`====================================================`);
  console.log(` Posts processed           : ${postUrls.length}`);
  console.log(` Engagers extracted        : ${totalEngagers}`);
  console.log(` Emails found (Apollo)     : ${totalEnriched}`);
  console.log(` Emails verified           : ${allVerified.length}${opts.skipVerify ? " (verification skipped)" : ""}`);
  console.log(` Leads added to Instantly  : ${leadsAdded}${opts.skipInstantly ? " (skipped)" : ""}`);
  if (opts.output) {
    console.log(` Output CSV                : ${opts.output}`);
  }
  console.log(`====================================================\n`);
}

main().catch((err) => {
  console.error(`\nFatal error: ${err.message}`);
  process.exit(1);
});
