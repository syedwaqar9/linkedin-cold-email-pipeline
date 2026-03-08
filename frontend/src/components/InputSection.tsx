import { useState, CSSProperties } from 'react'
import type { ApiKeys } from '../types'

interface Props {
  apiKeys: ApiKeys
  setApiKeys: (keys: ApiKeys) => void
  postUrls: string
  setPostUrls: (v: string) => void
  campaignId: string
  setCampaignId: (v: string) => void
  phantomId: string
  setPhantomId: (v: string) => void
  onRun: () => void
  running: boolean
}

const inputStyle: CSSProperties = {
  width: '100%',
  background: '#111113',
  border: '1px solid #1E1E24',
  borderRadius: 8,
  color: '#fff',
  fontSize: 14,
  fontFamily: 'Inter, sans-serif',
  padding: '10px 12px',
  outline: 'none',
  transition: 'border-color 0.15s',
  lineHeight: 1.5,
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  multiline = false,
  hint,
  rows = 3,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  multiline?: boolean
  hint?: string
  rows?: number
}) {
  const [focused, setFocused] = useState(false)
  const style = {
    ...inputStyle,
    borderColor: focused ? '#5E6AD2' : '#1E1E24',
    resize: multiline ? ('vertical' as const) : undefined,
  }
  return (
    <div>
      <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: '#9CA3AF', marginBottom: 6 }}>
        {label}
      </label>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          style={style}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          style={style}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      )}
      {hint && <p style={{ fontSize: 12, color: '#4B5563', marginTop: 4 }}>{hint}</p>}
    </div>
  )
}

export default function InputSection({
  apiKeys, setApiKeys, postUrls, setPostUrls,
  campaignId, setCampaignId, phantomId, setPhantomId,
  onRun, running,
}: Props) {
  const [keysOpen, setKeysOpen] = useState(true)
  const [multiMode, setMultiMode] = useState(false)

  const urlCount = postUrls.split('\n').filter((l) => l.trim().startsWith('http')).length

  return (
    <div style={{
      background: '#111113',
      border: '1px solid #1E1E24',
      borderRadius: 12,
      padding: 24,
      marginBottom: 24,
    }}>
      {/* Mode toggle */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {(['single', 'multiple'] as const).map((mode) => (
          <button
            key={mode}
            onClick={() => setMultiMode(mode === 'multiple')}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              border: '1px solid',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s',
              fontFamily: 'Inter, sans-serif',
              borderColor: (mode === 'multiple') === multiMode ? '#5E6AD2' : '#1E1E24',
              background: (mode === 'multiple') === multiMode ? 'rgba(94,106,210,0.15)' : 'transparent',
              color: (mode === 'multiple') === multiMode ? '#5E6AD2' : '#6B7280',
            }}
          >
            {mode === 'single' ? 'Single post' : 'Multiple posts'}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {multiMode ? (
          <Field
            label={`LinkedIn Post URLs  ${urlCount > 0 ? `(${urlCount} detected)` : ''}`}
            value={postUrls}
            onChange={setPostUrls}
            placeholder={'https://www.linkedin.com/feed/update/urn:li:activity:1234567890\nhttps://www.linkedin.com/feed/update/urn:li:activity:0987654321'}
            multiline
            rows={4}
            hint="One LinkedIn post URL per line"
          />
        ) : (
          <Field
            label="LinkedIn Post URL"
            value={postUrls}
            onChange={setPostUrls}
            placeholder="https://www.linkedin.com/feed/update/urn:li:activity:1234567890"
          />
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Field
            label="Instantly Campaign ID"
            value={campaignId}
            onChange={setCampaignId}
            placeholder="e.g. abc123def456"
            hint="Found in your Instantly campaign URL"
          />
          <Field
            label="Phantom ID (optional)"
            value={phantomId}
            onChange={setPhantomId}
            placeholder="Auto-detected from account"
            hint="Leave blank to auto-detect"
          />
        </div>

        {/* API Keys collapsible */}
        <div style={{ border: '1px solid #1E1E24', borderRadius: 8, overflow: 'hidden' }}>
          <button
            onClick={() => setKeysOpen((o) => !o)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              background: '#0D0D0F',
              border: 'none',
              color: '#9CA3AF',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              fontFamily: 'Inter, sans-serif',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 15 }}>🔑</span>
              API Keys
            </span>
            <span style={{ fontSize: 18, color: '#4B5563', transform: keysOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
              ⌄
            </span>
          </button>

          {keysOpen && (
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12, borderTop: '1px solid #1E1E24' }}>
              <p style={{ fontSize: 12, color: '#4B5563', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>🔒</span> Keys held in session memory only — never stored or transmitted beyond the API calls below
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field
                  label="PhantomBuster API Key"
                  value={apiKeys.phantombuster}
                  onChange={(v) => setApiKeys({ ...apiKeys, phantombuster: v })}
                  placeholder="Your PhantomBuster key"
                  type="password"
                />
                <Field
                  label="Apollo.io API Key"
                  value={apiKeys.apollo}
                  onChange={(v) => setApiKeys({ ...apiKeys, apollo: v })}
                  placeholder="Your Apollo key"
                  type="password"
                />
                <Field
                  label="MillionVerifier API Key"
                  value={apiKeys.millionverifier}
                  onChange={(v) => setApiKeys({ ...apiKeys, millionverifier: v })}
                  placeholder="Your MillionVerifier key"
                  type="password"
                />
                <Field
                  label="Instantly.ai API Key"
                  value={apiKeys.instantly}
                  onChange={(v) => setApiKeys({ ...apiKeys, instantly: v })}
                  placeholder="Your Instantly key"
                  type="password"
                />
              </div>
            </div>
          )}
        </div>

        <button
          onClick={onRun}
          disabled={running}
          style={{
            padding: '12px 24px',
            background: running ? '#2a2a35' : 'linear-gradient(135deg, #5E6AD2 0%, #4F5BBD 100%)',
            border: 'none',
            borderRadius: 8,
            color: running ? '#4B5563' : '#fff',
            fontSize: 15,
            fontWeight: 600,
            cursor: running ? 'not-allowed' : 'pointer',
            fontFamily: 'Inter, sans-serif',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            transition: 'opacity 0.15s',
            letterSpacing: '-0.01em',
          }}
        >
          {running ? (
            <>
              <span style={{
                width: 16, height: 16, border: '2px solid #4B5563',
                borderTopColor: '#5E6AD2', borderRadius: '50%',
                animation: 'spin 0.8s linear infinite', display: 'inline-block',
              }} />
              Pipeline running...
            </>
          ) : (
            '⚡ Extract & Launch Campaign'
          )}
        </button>
      </div>
    </div>
  )
}
