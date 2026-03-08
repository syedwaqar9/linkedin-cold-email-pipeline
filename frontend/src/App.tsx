import { useState, useRef } from 'react'
import type { ApiKeys, PipelineState, VerifiedContact } from './types'
import { initialPipelineState } from './types'
import {
  findPostEngagersPhantom,
  launchPhantom,
  pollPhantom,
  parsePhantomResults,
  enrichAll,
  verifyAll,
  addLeadsToInstantly,
} from './api'

import Header from './components/Header'
import InputSection from './components/InputSection'
import StepCard, { ProgressBar, SummaryLine, Spinner } from './components/StepCard'
import ContactTable from './components/ContactTable'
import PipelineFunnel from './components/PipelineFunnel'
import ExportOptions from './components/ExportOptions'

// ---- default keys from env (if any) -----------------------
// In the browser there are no env vars — user supplies them in the form

const DEFAULT_KEYS: ApiKeys = {
  phantombuster: '',
  apollo: '',
  millionverifier: '',
  instantly: '',
}

export default function App() {
  const [apiKeys, setApiKeys] = useState<ApiKeys>(DEFAULT_KEYS)
  const [postUrls, setPostUrls] = useState('')
  const [campaignId, setCampaignId] = useState('')
  const [phantomId, setPhantomId] = useState('')
  const [pipeline, setPipeline] = useState<PipelineState>(initialPipelineState)
  const [pollTicks, setPollTicks] = useState(0)
  const abortRef = useRef(false)

  // Helper to update pipeline state immutably
  const update = (patch: Partial<PipelineState> | ((p: PipelineState) => Partial<PipelineState>)) => {
    setPipeline((prev) => {
      const partial = typeof patch === 'function' ? patch(prev) : patch
      return { ...prev, ...partial }
    })
  }

  const parseUrls = (): string[] =>
    postUrls
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('http'))

  function validate(): string | null {
    if (!apiKeys.phantombuster) return 'PhantomBuster API key is required'
    if (!apiKeys.apollo) return 'Apollo.io API key is required'
    if (!apiKeys.millionverifier) return 'MillionVerifier API key is required'
    if (!apiKeys.instantly) return 'Instantly API key is required'
    if (!postUrls.trim()) return 'Enter at least one LinkedIn post URL'
    if (parseUrls().length === 0) return 'No valid URLs found — must start with http'
    if (!campaignId.trim()) return 'Instantly campaign ID is required'
    return null
  }

  async function runPipeline() {
    const err = validate()
    if (err) {
      update({ status: 'error', error: err })
      return
    }

    abortRef.current = false
    setPollTicks(0)

    // Reset state
    setPipeline({
      ...initialPipelineState,
      status: 'running',
      steps: { extract: 'running', enrich: 'pending', verify: 'pending', launch: 'pending' },
    })

    const urls = parseUrls()

    try {
      // ── Step 1: Extract ─────────────────────────────────────
      // Resolve phantom ID once
      let pid = phantomId.trim()
      if (!pid) {
        pid = await findPostEngagersPhantom(apiKeys.phantombuster)
      }

      const allEngagers: ReturnType<typeof parsePhantomResults> = []

      for (const url of urls) {
        const containerId = await launchPhantom(apiKeys.phantombuster, pid, url)
        setPollTicks(0)

        const output = await pollPhantom(
          apiKeys.phantombuster,
          pid,
          containerId,
          () => setPollTicks((n) => n + 1),
          5000,
          600_000
        )

        if (output.status === 'error') {
          throw new Error(`PhantomBuster error for ${url}: ${output.output || 'unknown'}`)
        }

        const raw = output.resultObject || output.output || '[]'
        const engagers = parsePhantomResults(raw)
        allEngagers.push(...engagers)
      }

      // De-duplicate by LinkedIn URL
      const seen = new Set<string>()
      const uniqueEngagers = allEngagers.filter((e) => {
        if (seen.has(e.linkedinUrl)) return false
        seen.add(e.linkedinUrl)
        return true
      })

      update({
        engagers: uniqueEngagers,
        steps: { extract: 'done', enrich: 'running', verify: 'pending', launch: 'pending' },
        enrichProgress: { current: 0, total: uniqueEngagers.length },
      })

      // ── Step 2: Enrich ──────────────────────────────────────
      const enriched = await enrichAll(
        apiKeys.apollo,
        uniqueEngagers,
        (current, total) => update({ enrichProgress: { current, total } }),
        500
      )

      update({
        enriched,
        steps: { extract: 'done', enrich: 'done', verify: 'running', launch: 'pending' },
        verifyProgress: { current: 0, total: enriched.filter((c) => c.emailFound).length },
      })

      // ── Step 3: Verify ──────────────────────────────────────
      const verified = await verifyAll(
        apiKeys.millionverifier,
        enriched,
        (current, total) => update({ verifyProgress: { current, total } }),
        400
      )

      update({
        verified,
        steps: { extract: 'done', enrich: 'done', verify: 'done', launch: 'running' },
      })

      // ── Step 4: Launch ──────────────────────────────────────
      const leadsAdded = await addLeadsToInstantly(
        apiKeys.instantly,
        campaignId.trim(),
        verified
      )

      update({
        leadsAdded,
        status: 'done',
        steps: { extract: 'done', enrich: 'done', verify: 'done', launch: 'done' },
      })
    } catch (e) {
      update({
        status: 'error',
        error: (e as Error).message,
        steps: {
          ...pipeline.steps,
          ...(pipeline.steps.extract === 'running' ? { extract: 'error' } : {}),
          ...(pipeline.steps.enrich === 'running' ? { enrich: 'error' } : {}),
          ...(pipeline.steps.verify === 'running' ? { verify: 'error' } : {}),
          ...(pipeline.steps.launch === 'running' ? { launch: 'error' } : {}),
        },
      })
    }
  }

  const running = pipeline.status === 'running'
  const done = pipeline.status === 'done'
  const { engagers, enriched, verified, leadsAdded } = pipeline

  const validCount = verified.filter((c) => c.verificationStatus === 'valid').length
  const invalidCount = verified.filter((c) => c.verificationStatus === 'invalid').length
  const riskyCount = verified.filter((c) => c.verificationStatus === 'risky').length

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '48px 24px 80px' }}>
      <Header />

      {/* Error banner */}
      {pipeline.status === 'error' && pipeline.error && (
        <div style={{
          background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
          borderRadius: 10, padding: '14px 18px', marginBottom: 20,
          fontSize: 14, color: '#FCA5A5', lineHeight: 1.6,
          whiteSpace: 'pre-wrap',
        }}>
          <strong style={{ color: '#EF4444' }}>Error — </strong>{pipeline.error}
        </div>
      )}

      <InputSection
        apiKeys={apiKeys}
        setApiKeys={setApiKeys}
        postUrls={postUrls}
        setPostUrls={setPostUrls}
        campaignId={campaignId}
        setCampaignId={setCampaignId}
        phantomId={phantomId}
        setPhantomId={setPhantomId}
        onRun={runPipeline}
        running={running}
      />

      {/* Pipeline steps — only show once started */}
      {pipeline.status !== 'idle' && (
        <div>
          {/* ── Step 1: Extract ─────────────────────────── */}
          <StepCard number={1} title="LinkedIn Extraction" status={pipeline.steps.extract}>
            {pipeline.steps.extract === 'running' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Spinner />
                <span style={{ fontSize: 14, color: '#9CA3AF' }}>
                  Extracting engagers from LinkedIn...
                  {pollTicks > 0 && <span style={{ color: '#4B5563' }}> (polled {pollTicks}×)</span>}
                </span>
              </div>
            )}
            {(pipeline.steps.extract === 'done' || pipeline.steps.extract === 'error') && engagers.length > 0 && (
              <>
                <SummaryLine
                  icon="👥"
                  text={`Found ${engagers.length} people who engaged with ${parseUrls().length > 1 ? `${parseUrls().length} posts` : 'this post'}`}
                  color="#10B981"
                />
                <div style={{ marginTop: 16 }}>
                  <ContactTable contacts={engagers} mode="engagers" />
                </div>
              </>
            )}
            {pipeline.steps.extract === 'error' && engagers.length === 0 && (
              <SummaryLine icon="❌" text="Extraction failed — see error above" color="#EF4444" />
            )}
          </StepCard>

          {/* ── Step 2: Enrich ──────────────────────────── */}
          <StepCard number={2} title="Email Enrichment (Apollo)" status={pipeline.steps.enrich}>
            {pipeline.steps.enrich === 'running' && (
              <ProgressBar
                current={pipeline.enrichProgress.current}
                total={pipeline.enrichProgress.total}
                label="Enriching via Apollo..."
              />
            )}
            {(pipeline.steps.enrich === 'done' || pipeline.steps.enrich === 'error') && enriched.length > 0 && (
              <>
                <SummaryLine
                  icon="📧"
                  text={`Found emails for ${enriched.filter((c) => c.emailFound).length} out of ${enriched.length} people`}
                  color="#10B981"
                />
                {enriched.filter((c) => !c.emailFound).length > 0 && (
                  <SummaryLine
                    icon="⚠️"
                    text={`${enriched.filter((c) => !c.emailFound).length} people skipped (no email found) — shown grayed out`}
                    color="#F59E0B"
                  />
                )}
                <div style={{ marginTop: 16 }}>
                  <ContactTable contacts={enriched} mode="enriched" />
                </div>
              </>
            )}
          </StepCard>

          {/* ── Step 3: Verify ──────────────────────────── */}
          <StepCard number={3} title="Email Verification (MillionVerifier)" status={pipeline.steps.verify}>
            {pipeline.steps.verify === 'running' && (
              <ProgressBar
                current={pipeline.verifyProgress.current}
                total={pipeline.verifyProgress.total}
                label="Verifying emails via MillionVerifier..."
              />
            )}
            {(pipeline.steps.verify === 'done' || pipeline.steps.verify === 'error') && verified.length > 0 && (
              <>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
                  {[
                    { label: 'Valid', count: validCount, color: '#10B981', bg: 'rgba(16,185,129,0.1)' },
                    { label: 'Invalid', count: invalidCount, color: '#EF4444', bg: 'rgba(239,68,68,0.08)' },
                    { label: 'Risky', count: riskyCount, color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' },
                  ].map(({ label, count, color, bg }) => (
                    <div key={label} style={{
                      padding: '10px 18px', borderRadius: 8,
                      background: bg, border: `1px solid ${color}30`,
                      textAlign: 'center',
                    }}>
                      <div style={{ fontSize: 22, fontWeight: 700, color, letterSpacing: '-0.03em' }}>{count}</div>
                      <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{label}</div>
                    </div>
                  ))}
                  <div style={{
                    padding: '10px 18px', borderRadius: 8,
                    background: '#0D0D0F', border: '1px solid #1E1E24',
                    textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 22, fontWeight: 700, color: '#9CA3AF', letterSpacing: '-0.03em' }}>{verified.length}</div>
                    <div style={{ fontSize: 12, color: '#4B5563', marginTop: 2 }}>Total checked</div>
                  </div>
                </div>
                <ContactTable contacts={verified} mode="verified" />
              </>
            )}
          </StepCard>

          {/* ── Step 4: Launch ──────────────────────────── */}
          <StepCard number={4} title="Campaign Launch (Instantly)" status={pipeline.steps.launch}>
            {pipeline.steps.launch === 'running' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Spinner />
                <span style={{ fontSize: 14, color: '#9CA3AF' }}>
                  Adding {validCount} verified leads to Instantly campaign...
                </span>
              </div>
            )}
            {pipeline.steps.launch === 'done' && (
              <div className="fade-in">
                {/* Success card */}
                <div style={{
                  background: 'rgba(16,185,129,0.06)',
                  border: '1px solid rgba(16,185,129,0.2)',
                  borderRadius: 10, padding: '18px 20px', marginBottom: 16,
                }}>
                  <div style={{ fontSize: 28, fontWeight: 800, color: '#10B981', letterSpacing: '-0.04em', marginBottom: 4 }}>
                    {leadsAdded.toLocaleString()} leads added
                  </div>
                  <div style={{ fontSize: 13, color: '#6B7280' }}>
                    Campaign: <span style={{ color: '#9CA3AF', fontFamily: 'monospace' }}>{campaignId}</span>
                  </div>
                </div>

                {/* Personalization fields */}
                <div>
                  <p style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>
                    Personalization fields sent with each lead:
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {['{{first_name}}', '{{last_name}}', '{{company_name}}', '{{linkedin_url}}', '{{headline}}', '{{title}}', '{{full_name}}'].map((field) => (
                      <code key={field} style={{
                        padding: '3px 8px', borderRadius: 5,
                        background: 'rgba(94,106,210,0.12)', color: '#5E6AD2',
                        fontSize: 12, fontFamily: 'monospace',
                        border: '1px solid rgba(94,106,210,0.2)',
                      }}>
                        {field}
                      </code>
                    ))}
                  </div>
                </div>

                {/* View in Instantly button */}
                <div style={{ marginTop: 16 }}>
                  <a
                    href={`https://app.instantly.ai/app/campaigns/${campaignId}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '9px 16px',
                      background: 'rgba(94,106,210,0.12)',
                      border: '1px solid rgba(94,106,210,0.3)',
                      borderRadius: 8,
                      color: '#5E6AD2',
                      fontSize: 13, fontWeight: 500,
                      textDecoration: 'none',
                    }}
                  >
                    View campaign in Instantly ↗
                  </a>
                </div>
              </div>
            )}
          </StepCard>

          {/* ── Summary + Export ────────────────────────── */}
          {done && (
            <div className="fade-in">
              <PipelineFunnel
                engagers={engagers.length}
                emails={enriched.filter((c) => c.emailFound).length}
                verified={validCount}
                added={leadsAdded}
              />
              <ExportOptions
                allContacts={verified as VerifiedContact[]}
                engagers={engagers.length}
                emails={enriched.filter((c) => c.emailFound).length}
                verified={validCount}
                added={leadsAdded}
                campaignId={campaignId}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
