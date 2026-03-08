// ============================================================
// Browser-compatible API calls for the LinkedIn pipeline
// ============================================================

import type { Engager, EnrichedContact, VerifiedContact, ApiKeys } from './types'

const PHANTOM_BASE = 'https://api.phantombuster.com/api/v2'
const APOLLO_BASE = 'https://api.apollo.io/v1'
const MV_BASE = 'https://api.millionverifier.com/api/v3'
const INSTANTLY_BASE = 'https://api.instantly.ai/api/v2'

// ---- helpers -----------------------------------------------

async function apiFetch<T>(url: string, options: RequestInit = {}, label = ''): Promise<T> {
  const res = await fetch(url, options)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`[${label}] HTTP ${res.status}: ${body.slice(0, 400)}`)
  }
  return res.json() as Promise<T>
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

// ============================================================
// PhantomBuster
// ============================================================

interface PhantomListItem { id: string; name: string }
interface PhantomOutputPoll { status: string; output?: string; resultObject?: string }

export async function findPostEngagersPhantom(apiKey: string): Promise<string> {
  const data = await apiFetch<Record<string, unknown>>(
    `${PHANTOM_BASE}/agents/fetch-all`,
    { headers: { 'X-Phantombuster-Key': apiKey } },
    'PhantomBuster/list'
  )

  console.log('[PhantomBuster] fetch-all response:', JSON.stringify(data, null, 2))

  // The API may return { agents: [] } or just an array at the root
  const list: PhantomListItem[] = Array.isArray(data)
    ? (data as PhantomListItem[])
    : Array.isArray(data.agents)
      ? (data.agents as PhantomListItem[])
      : Array.isArray(data.phantoms)
        ? (data.phantoms as PhantomListItem[])
        : []

  if (list.length === 0) {
    throw new Error(
      `PhantomBuster returned no agents. Full response: ${JSON.stringify(data)}\n\n` +
      `Check your API key or paste the Phantom ID directly into the Phantom ID field.`
    )
  }

  const targets = ['post liker', 'post commenter', 'post engager']
  const phantom = list.find((p) =>
    p?.name && targets.some((t) => p.name.toLowerCase().includes(t))
  )

  if (!phantom) {
    const names = list.map((p) => `${p?.name ?? '?'} (${p?.id ?? '?'})`).join(', ')
    throw new Error(
      `No LinkedIn Post Likers/Commenters phantom found.\n` +
      `Available (${list.length}): ${names}\n\n` +
      `Create a "LinkedIn Post Likers" or "LinkedIn Post Commenters" phantom in your PhantomBuster account, or paste its ID into the Phantom ID field.`
    )
  }

  console.log(`[PhantomBuster] Using phantom: "${phantom.name}" (${phantom.id})`)
  return phantom.id
}

export async function launchPhantom(apiKey: string, phantomId: string, postUrl: string): Promise<string> {
  const data = await apiFetch<{ containerId: string }>(
    `${PHANTOM_BASE}/agents/launch`,
    {
      method: 'POST',
      headers: { 'X-Phantombuster-Key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: phantomId, argument: JSON.stringify({ postUrl, numberOfLikersToScrape: 2500 }) }),
    },
    'PhantomBuster/launch'
  )
  return data.containerId
}

export async function pollPhantom(
  apiKey: string,
  phantomId: string,
  containerId: string,
  onTick: () => void,
  pollMs = 5000,
  timeoutMs = 600_000
): Promise<PhantomOutputPoll> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await delay(pollMs)
    const data = await apiFetch<PhantomOutputPoll>(
      `${PHANTOM_BASE}/agents/fetch-output?id=${phantomId}&containerId=${containerId}`,
      { headers: { 'X-Phantombuster-Key': apiKey } },
      'PhantomBuster/poll'
    )
    onTick()
    if (data.status === 'finished' || data.status === 'error') return data
  }
  throw new Error('PhantomBuster timed out')
}

export function parsePhantomResults(rawJson: string): Engager[] {
  let rows: Record<string, string>[]
  try { rows = JSON.parse(rawJson) } catch { throw new Error('Could not parse PhantomBuster result JSON') }
  return rows
    .filter((r) => r.profileUrl || r.linkedinUrl || r.linkedin_url)
    .map((r) => {
      const linkedinUrl = r.profileUrl || r.linkedinUrl || r.linkedin_url || ''
      const fullName = r.fullName || r.name || `${r.firstName || ''} ${r.lastName || ''}`.trim()
      const parts = fullName.split(' ')
      return {
        fullName,
        firstName: r.firstName || parts[0] || '',
        lastName: r.lastName || parts.slice(1).join(' ') || '',
        linkedinUrl,
        headline: r.headline || r.title || '',
        company: r.company || r.companyName || r.employer || '',
      }
    })
}

// ============================================================
// Apollo People Enrichment
// ============================================================

interface ApolloPersonResponse {
  person?: {
    email?: string
    title?: string
    organization?: { name?: string }
    first_name?: string
    last_name?: string
  }
}

export async function enrichPerson(apiKey: string, engager: Engager): Promise<EnrichedContact> {
  try {
    const body: Record<string, string> = { api_key: apiKey }
    if (engager.linkedinUrl) body.linkedin_url = engager.linkedinUrl
    if (engager.firstName) body.first_name = engager.firstName
    if (engager.lastName) body.last_name = engager.lastName
    if (engager.company) body.organization_name = engager.company

    const data = await apiFetch<ApolloPersonResponse>(
      `${APOLLO_BASE}/people/match`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
        body: JSON.stringify(body),
      },
      'Apollo/enrich'
    )

    const person = data.person
    if (!person?.email) {
      return { ...engager, email: '', title: engager.headline, emailFound: false }
    }
    return {
      ...engager,
      email: person.email,
      title: person.title || engager.headline,
      company: person.organization?.name || engager.company,
      firstName: person.first_name || engager.firstName,
      lastName: person.last_name || engager.lastName,
      emailFound: true,
    }
  } catch {
    return { ...engager, email: '', title: engager.headline, emailFound: false }
  }
}

export async function enrichAll(
  apiKey: string,
  engagers: Engager[],
  onProgress: (current: number, total: number) => void,
  delayMs = 500
): Promise<EnrichedContact[]> {
  const results: EnrichedContact[] = []
  for (let i = 0; i < engagers.length; i++) {
    const contact = await enrichPerson(apiKey, engagers[i])
    results.push(contact)
    onProgress(i + 1, engagers.length)
    if (i < engagers.length - 1) await delay(delayMs)
  }
  return results
}

// ============================================================
// MillionVerifier (single verify per email — browser safe)
// ============================================================

interface MVResult {
  result: string
  resultcode: number
  free?: boolean
  role?: boolean
}

function mvCodeToStatus(code: number): VerifiedContact['verificationStatus'] {
  if (code === 1) return 'valid'
  if (code === 2) return 'risky'
  if (code === 3) return 'invalid'
  return 'unknown'
}

export async function verifyEmail(apiKey: string, email: string): Promise<VerifiedContact['verificationStatus']> {
  try {
    const data = await apiFetch<MVResult>(
      `${MV_BASE}/?api=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(email)}`,
      {},
      'MillionVerifier'
    )
    return mvCodeToStatus(data.resultcode)
  } catch {
    return 'unknown'
  }
}

export async function verifyAll(
  apiKey: string,
  contacts: EnrichedContact[],
  onProgress: (current: number, total: number) => void,
  delayMs = 300
): Promise<VerifiedContact[]> {
  const withEmail = contacts.filter((c) => c.emailFound && c.email)
  const results: VerifiedContact[] = []

  for (let i = 0; i < withEmail.length; i++) {
    const c = withEmail[i]
    const status = await verifyEmail(apiKey, c.email)
    results.push({ ...c, verificationStatus: status })
    onProgress(i + 1, withEmail.length)
    if (i < withEmail.length - 1) await delay(delayMs)
  }
  return results
}

// ============================================================
// Instantly — add leads to campaign
// ============================================================

interface InstantlyLeadPayload {
  campaign_id: string
  email: string
  first_name?: string
  last_name?: string
  company_name?: string
  variables?: Record<string, string>
}

interface InstantlyBatchResponse {
  status?: string
  leads_added?: number
}

export async function addLeadsToInstantly(
  apiKey: string,
  campaignId: string,
  contacts: VerifiedContact[]
): Promise<number> {
  if (contacts.length === 0) return 0

  const validLeads = contacts.filter((c) => c.verificationStatus === 'valid')
  if (validLeads.length === 0) return 0

  const leads: InstantlyLeadPayload[] = validLeads.map((c) => ({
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
  }))

  const BATCH = 1000
  let added = 0
  for (let i = 0; i < leads.length; i += BATCH) {
    const batch = leads.slice(i, i + BATCH)
    const data = await apiFetch<InstantlyBatchResponse>(
      `${INSTANTLY_BASE}/leads`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(batch),
      },
      'Instantly/addLeads'
    )
    added += data.leads_added ?? batch.length
  }
  return added
}

// ============================================================
// CSV export
// ============================================================

function csvEscape(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`
  }
  return val
}

export function contactsToCsv(contacts: VerifiedContact[]): string {
  const headers = ['email', 'first_name', 'last_name', 'full_name', 'company', 'title', 'headline', 'linkedin_url', 'verification_status']
  const rows = contacts.map((c) =>
    [c.email, c.firstName, c.lastName, c.fullName, c.company, c.title, c.headline, c.linkedinUrl, c.verificationStatus]
      .map(String)
      .map(csvEscape)
      .join(',')
  )
  return [headers.join(','), ...rows].join('\n')
}

export function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
