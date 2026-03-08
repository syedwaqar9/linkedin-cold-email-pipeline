import { useState } from 'react'
import type { VerifiedContact } from '../types'
import { contactsToCsv, downloadCsv } from '../api'

interface Props {
  allContacts: VerifiedContact[]
  engagers: number
  emails: number
  verified: number
  added: number
  campaignId: string
}

function ExportButton({
  onClick, children, icon,
}: { onClick: () => void; children: React.ReactNode; icon: string }) {
  const [hover, setHover] = useState(false)
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '10px 16px',
        background: hover ? '#1A1A22' : '#141418',
        border: '1px solid #1E1E24',
        borderRadius: 8,
        color: '#D1D5DB',
        fontSize: 13, fontWeight: 500,
        cursor: 'pointer',
        fontFamily: 'Inter, sans-serif',
        transition: 'background 0.15s',
      }}
    >
      <span>{icon}</span>
      {children}
    </button>
  )
}

export default function ExportOptions({ allContacts, engagers, emails, verified, added, campaignId }: Props) {
  const [copied, setCopied] = useState(false)

  const handleDownloadAll = () => {
    const csv = contactsToCsv(allContacts)
    downloadCsv(csv, `linkedin-leads-all-${Date.now()}.csv`)
  }

  const handleDownloadVerified = () => {
    const validOnly = allContacts.filter((c) => c.verificationStatus === 'valid')
    const csv = contactsToCsv(validOnly)
    downloadCsv(csv, `linkedin-leads-verified-${Date.now()}.csv`)
  }

  const handleCopySummary = () => {
    const summary = [
      '📊 LinkedIn Pipeline Summary',
      `Campaign: ${campaignId}`,
      `Date: ${new Date().toLocaleDateString()}`,
      '',
      `Engagers extracted: ${engagers}`,
      `Emails found: ${emails} (${engagers ? Math.round((emails / engagers) * 100) : 0}%)`,
      `Emails verified: ${verified} (${emails ? Math.round((verified / emails) * 100) : 0}%)`,
      `Leads added to Instantly: ${added}`,
      `Overall conversion: ${engagers ? Math.round((added / engagers) * 100) : 0}%`,
    ].join('\n')
    navigator.clipboard.writeText(summary).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div style={{
      background: '#111113',
      border: '1px solid #1E1E24',
      borderRadius: 12,
      padding: 20,
    }}>
      <h3 style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 16 }}>
        Export
      </h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <ExportButton onClick={handleDownloadAll} icon="⬇">
          Download All Leads ({allContacts.length})
        </ExportButton>
        <ExportButton onClick={handleDownloadVerified} icon="✓">
          Download Verified Only ({allContacts.filter((c) => c.verificationStatus === 'valid').length})
        </ExportButton>
        <ExportButton onClick={handleCopySummary} icon={copied ? '✓' : '📋'}>
          {copied ? 'Copied!' : 'Copy Summary'}
        </ExportButton>
      </div>
    </div>
  )
}
