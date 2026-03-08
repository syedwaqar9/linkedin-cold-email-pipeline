// ============================================================
// APIs — PhantomBuster, Apollo, MillionVerifier, Instantly
// ============================================================

const PHANTOM_BASE = "https://api.phantombuster.com/api/v2";
const APOLLO_BASE = "https://api.apollo.io/v1";
const MV_BASE = "https://api.millionverifier.com/api/v3";
const INSTANTLY_BASE = "https://api.instantly.ai/api/v2";

// ---- shared helpers ----------------------------------------

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  label = ""
): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`[${label}] HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---- types --------------------------------------------------

export interface Engager {
  fullName: string;
  firstName: string;
  lastName: string;
  linkedinUrl: string;
  headline: string;
  company: string;
}

export interface EnrichedContact extends Engager {
  email: string;
  title: string;
}

export interface VerifiedContact extends EnrichedContact {
  verificationStatus: string;
}

// ============================================================
// PhantomBuster
// ============================================================

interface PhantomListItem {
  id: string;
  name: string;
}

interface PhantomOutput {
  status: string;
  output?: string;
  resultObject?: string;
}

// Find the first phantom whose name matches likers or commenters
export async function findPostEngagersPhantom(apiKey: string): Promise<string> {
  const data = await apiFetch<{ agents: PhantomListItem[] }>(
    `${PHANTOM_BASE}/agents/fetch-all`,
    { headers: { "X-Phantombuster-Key": apiKey } },
    "PhantomBuster/list"
  );

  const targets = ["post liker", "post commenter", "post engager"];
  const phantom = data.agents.find((p) =>
    targets.some((t) => p.name.toLowerCase().includes(t))
  );

  if (!phantom) {
    const names = data.agents.map((p) => `  • ${p.name} (${p.id})`).join("\n");
    throw new Error(
      `No LinkedIn Post Likers/Commenters phantom found.\nAvailable phantoms:\n${names}\n\nCreate a "LinkedIn Post Likers" or "LinkedIn Post Commenters" phantom in your PhantomBuster account first.`
    );
  }

  console.log(`  Found phantom: "${phantom.name}" (${phantom.id})`);
  return phantom.id;
}

// Launch a phantom with the post URL as argument
export async function launchPhantom(
  apiKey: string,
  phantomId: string,
  postUrl: string
): Promise<string> {
  const data = await apiFetch<{ containerId: string }>(
    `${PHANTOM_BASE}/agents/launch`,
    {
      method: "POST",
      headers: {
        "X-Phantombuster-Key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: phantomId,
        argument: JSON.stringify({ postUrl, numberOfLikersToScrape: 2500 }),
      }),
    },
    "PhantomBuster/launch"
  );
  return data.containerId;
}

// Poll until the phantom finishes, return output
export async function waitForPhantom(
  apiKey: string,
  phantomId: string,
  containerId: string,
  pollIntervalMs = 5000,
  timeoutMs = 600_000
): Promise<PhantomOutput> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await delay(pollIntervalMs);
    const data = await apiFetch<PhantomOutput>(
      `${PHANTOM_BASE}/agents/fetch-output?id=${phantomId}&containerId=${containerId}`,
      { headers: { "X-Phantombuster-Key": apiKey } },
      "PhantomBuster/poll"
    );
    if (data.status === "finished" || data.status === "error") return data;
    process.stdout.write(".");
  }
  throw new Error("PhantomBuster timed out waiting for phantom to finish");
}

// Parse raw phantom result rows into Engager objects
export function parsePhantomResults(rawJson: string): Engager[] {
  let rows: Record<string, string>[];
  try {
    rows = JSON.parse(rawJson);
  } catch {
    throw new Error("Could not parse PhantomBuster result JSON");
  }

  return rows
    .filter((r) => r.profileUrl || r.linkedinUrl || r.linkedin_url)
    .map((r) => {
      const linkedinUrl =
        r.profileUrl || r.linkedinUrl || r.linkedin_url || "";
      const fullName =
        r.fullName || r.name || `${r.firstName || ""} ${r.lastName || ""}`.trim();
      const parts = fullName.split(" ");
      const firstName = r.firstName || parts[0] || "";
      const lastName = r.lastName || parts.slice(1).join(" ") || "";
      return {
        fullName,
        firstName,
        lastName,
        linkedinUrl,
        headline: r.headline || r.title || "",
        company: r.company || r.companyName || r.employer || "",
      };
    });
}

// Full PhantomBuster flow: find phantom → launch → poll → parse
export async function extractEngagers(
  apiKey: string,
  postUrl: string,
  phantomId?: string
): Promise<Engager[]> {
  const id = phantomId || (await findPostEngagersPhantom(apiKey));
  console.log(`  Launching phantom for: ${postUrl}`);
  const containerId = await launchPhantom(apiKey, id, postUrl);
  console.log(`  Container ID: ${containerId} — polling for results`);
  const output = await waitForPhantom(apiKey, id, containerId);
  console.log(); // newline after dots
  if (output.status === "error") {
    throw new Error(`PhantomBuster error: ${output.output || "unknown"}`);
  }
  const raw = output.resultObject || output.output || "[]";
  return parsePhantomResults(raw);
}

// ============================================================
// Apollo People Enrichment
// ============================================================

interface ApolloEnrichResponse {
  person?: {
    email?: string;
    title?: string;
    organization?: { name?: string };
    first_name?: string;
    last_name?: string;
  };
}

export async function enrichPerson(
  apiKey: string,
  engager: Engager
): Promise<EnrichedContact | null> {
  try {
    const body: Record<string, string> = {
      api_key: apiKey,
    };
    if (engager.linkedinUrl) body.linkedin_url = engager.linkedinUrl;
    if (engager.firstName) body.first_name = engager.firstName;
    if (engager.lastName) body.last_name = engager.lastName;
    if (engager.company) body.organization_name = engager.company;

    const data = await apiFetch<ApolloEnrichResponse>(
      `${APOLLO_BASE}/people/match`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-cache",
        },
        body: JSON.stringify(body),
      },
      "Apollo/enrich"
    );

    const person = data.person;
    if (!person?.email) return null;

    return {
      ...engager,
      email: person.email,
      title: person.title || engager.headline,
      company: person.organization?.name || engager.company,
      firstName: person.first_name || engager.firstName,
      lastName: person.last_name || engager.lastName,
    };
  } catch (err) {
    console.warn(`  [Apollo] Skipped ${engager.fullName}: ${(err as Error).message}`);
    return null;
  }
}

export async function enrichAll(
  apiKey: string,
  engagers: Engager[],
  delayMs = 500
): Promise<EnrichedContact[]> {
  const results: EnrichedContact[] = [];
  for (let i = 0; i < engagers.length; i++) {
    const e = engagers[i];
    process.stdout.write(`\r  Enriching ${i + 1}/${engagers.length}: ${e.fullName.padEnd(40)}`);
    const contact = await enrichPerson(apiKey, e);
    if (contact) results.push(contact);
    if (i < engagers.length - 1) await delay(delayMs);
  }
  console.log();
  return results;
}

// ============================================================
// MillionVerifier
// ============================================================

interface MVSingleResult {
  result: string; // "ok", "invalid", "unknown", etc.
  resultcode: number;
  free: boolean;
  role: boolean;
}

interface MVBulkStatus {
  status: string; // "finished", "running", etc.
  total_verified: number;
}

interface MVBulkResult {
  data: Array<{ email: string; result: string; resultcode: number }>;
}

const MV_VALID_CODES = new Set([1]); // resultcode 1 = ok/deliverable

export async function verifySingle(
  apiKey: string,
  email: string
): Promise<boolean> {
  const data = await apiFetch<MVSingleResult>(
    `${MV_BASE}/?api=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(email)}`,
    {},
    "MillionVerifier/single"
  );
  return MV_VALID_CODES.has(data.resultcode);
}

export async function verifyBulkFile(
  apiKey: string,
  emails: string[]
): Promise<Map<string, boolean>> {
  // Upload as a text file
  const blob = new Blob([emails.join("\n")], { type: "text/plain" });
  const form = new FormData();
  form.append("file_contents", blob, "emails.txt");
  form.append("include_free", "1");
  form.append("include_role", "1");

  const upload = await apiFetch<{ file_id: string }>(
    `${MV_BASE}/bulk/`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    },
    "MillionVerifier/upload"
  );

  const fileId = upload.file_id;
  console.log(`  Bulk file uploaded (id: ${fileId}), waiting for results`);

  // Poll until finished
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    await delay(5000);
    const status = await apiFetch<MVBulkStatus>(
      `${MV_BASE}/bulk/${fileId}/`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
      "MillionVerifier/status"
    );
    process.stdout.write(".");
    if (status.status === "finished") break;
  }
  console.log();

  const results = await apiFetch<MVBulkResult>(
    `${MV_BASE}/bulk/${fileId}/download/`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
    "MillionVerifier/download"
  );

  const map = new Map<string, boolean>();
  for (const row of results.data) {
    map.set(row.email.toLowerCase(), MV_VALID_CODES.has(row.resultcode));
  }
  return map;
}

// Choose bulk if many emails, single otherwise
export async function verifyEmails(
  apiKey: string,
  contacts: EnrichedContact[]
): Promise<VerifiedContact[]> {
  const emails = contacts.map((c) => c.email);

  if (emails.length === 0) return [];

  let validSet: Set<string>;

  if (emails.length >= 5) {
    const map = await verifyBulkFile(apiKey, emails);
    validSet = new Set(
      [...map.entries()].filter(([, ok]) => ok).map(([e]) => e)
    );
  } else {
    // Single-by-single for small batches
    validSet = new Set<string>();
    for (const email of emails) {
      const ok = await verifySingle(apiKey, email);
      if (ok) validSet.add(email.toLowerCase());
      await delay(300);
    }
  }

  return contacts
    .filter((c) => validSet.has(c.email.toLowerCase()))
    .map((c) => ({ ...c, verificationStatus: "valid" }));
}

// ============================================================
// Instantly
// ============================================================

interface InstantlyLeadPayload {
  campaign_id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
  variables?: Record<string, string>;
}

interface InstantlyBatchResponse {
  status: string;
  leads_added?: number;
}

export async function addLeadsToInstantly(
  apiKey: string,
  campaignId: string,
  contacts: VerifiedContact[]
): Promise<number> {
  if (contacts.length === 0) return 0;

  const leads: InstantlyLeadPayload[] = contacts.map((c) => ({
    campaign_id: campaignId,
    email: c.email,
    first_name: c.firstName,
    last_name: c.lastName,
    company_name: c.company,
    variables: {
      linkedin_url: c.linkedinUrl,
      headline: c.headline,
      title: c.title,
      full_name: c.fullName,
    },
  }));

  // Instantly supports up to 1000 leads per batch
  const BATCH = 1000;
  let added = 0;

  for (let i = 0; i < leads.length; i += BATCH) {
    const batch = leads.slice(i, i + BATCH);
    const data = await apiFetch<InstantlyBatchResponse>(
      `${INSTANTLY_BASE}/leads`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(batch),
      },
      "Instantly/addLeads"
    );
    added += data.leads_added ?? batch.length;
  }

  return added;
}
