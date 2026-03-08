import type { Engager, EnrichedContact, VerifiedContact } from '../types'

const MAX_ROWS = 150

type AnyContact = Engager | EnrichedContact | VerifiedContact

function isEnriched(c: AnyContact): c is EnrichedContact {
  return 'emailFound' in c
}
function isVerified(c: AnyContact): c is VerifiedContact {
  return 'verificationStatus' in c
}

const statusBadge = (status: VerifiedContact['verificationStatus']) => {
  const map = {
    valid: { bg: 'rgba(16,185,129,0.15)', color: '#10B981', label: 'Valid' },
    invalid: { bg: 'rgba(239,68,68,0.12)', color: '#EF4444', label: 'Invalid' },
    risky: { bg: 'rgba(245,158,11,0.12)', color: '#F59E0B', label: 'Risky' },
    unknown: { bg: 'rgba(107,114,128,0.15)', color: '#6B7280', label: 'Unknown' },
  }
  const s = map[status]
  return (
    <span style={{
      padding: '2px 8px', borderRadius: 4, fontSize: 12, fontWeight: 500,
      background: s.bg, color: s.color,
    }}>
      {s.label}
    </span>
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th style={{
      padding: '8px 12px', textAlign: 'left', fontSize: 12, fontWeight: 500,
      color: '#6B7280', whiteSpace: 'nowrap', borderBottom: '1px solid #1A1A20',
    }}>
      {children}
    </th>
  )
}

function Td({ children, muted = false }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <td style={{
      padding: '9px 12px', fontSize: 13,
      color: muted ? '#4B5563' : '#D1D5DB',
      borderBottom: '1px solid #141418',
      maxWidth: 220,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }}>
      {children}
    </td>
  )
}

function truncate(s: string, max = 40) {
  return s && s.length > max ? s.slice(0, max) + '…' : s
}

interface Props {
  contacts: AnyContact[]
  mode: 'engagers' | 'enriched' | 'verified'
}

export default function ContactTable({ contacts, mode }: Props) {
  const shown = contacts.slice(0, MAX_ROWS)

  return (
    <div>
      <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid #1A1A20' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 600 }}>
          <thead style={{ background: '#0D0D0F' }}>
            <tr>
              <Th>Name</Th>
              <Th>Headline</Th>
              <Th>Company</Th>
              {(mode === 'enriched' || mode === 'verified') && <Th>Email</Th>}
              {mode === 'verified' && <Th>Status</Th>}
              <Th>LinkedIn</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c, i) => {
              const enriched = isEnriched(c) ? c : null
              const verified = isVerified(c) ? c : null
              const noEmail = enriched && !enriched.emailFound
              return (
                <tr key={i} style={{ opacity: noEmail ? 0.45 : 1 }}>
                  <Td>{c.fullName || `${c.firstName} ${c.lastName}`.trim() || '—'}</Td>
                  <Td muted>{truncate(c.headline, 45) || '—'}</Td>
                  <Td muted>{truncate(c.company, 30) || '—'}</Td>
                  {(mode === 'enriched' || mode === 'verified') && (
                    <Td muted={!enriched?.emailFound}>
                      {enriched?.email || <span style={{ color: '#374151', fontStyle: 'italic', fontSize: 12 }}>No email found</span>}
                    </Td>
                  )}
                  {mode === 'verified' && verified && (
                    <Td>{statusBadge(verified.verificationStatus)}</Td>
                  )}
                  <Td>
                    {c.linkedinUrl ? (
                      <a
                        href={c.linkedinUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#5E6AD2', textDecoration: 'none', fontSize: 12 }}
                      >
                        View ↗
                      </a>
                    ) : '—'}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {contacts.length > MAX_ROWS && (
        <p style={{ fontSize: 12, color: '#4B5563', marginTop: 8, textAlign: 'center' }}>
          Showing first {MAX_ROWS} of {contacts.length} — all will be processed and exported
        </p>
      )}
    </div>
  )
}
