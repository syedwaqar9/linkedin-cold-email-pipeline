interface Stage {
  label: string
  value: number
  color: string
}

function pct(val: number, max: number) {
  if (max === 0) return 0
  return Math.round((val / max) * 100)
}

function ConversionArrow({ rate }: { rate: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0' }}>
      <div style={{ flex: 1, height: 1, background: '#1E1E24' }} />
      <span style={{ fontSize: 11, color: '#4B5563', whiteSpace: 'nowrap' }}>
        {rate}% kept
      </span>
      <div style={{ flex: 1, height: 1, background: '#1E1E24' }} />
    </div>
  )
}

export default function PipelineFunnel({
  engagers, emails, verified, added,
}: {
  engagers: number; emails: number; verified: number; added: number
}) {
  const stages: Stage[] = [
    { label: 'Engagers extracted', value: engagers, color: '#5E6AD2' },
    { label: 'Emails found', value: emails, color: '#8B5CF6' },
    { label: 'Emails verified', value: verified, color: '#10B981' },
    { label: 'Leads added', value: added, color: '#F59E0B' },
  ]
  const maxVal = engagers || 1

  return (
    <div style={{
      background: '#111113',
      border: '1px solid #1E1E24',
      borderRadius: 12,
      padding: 24,
      marginBottom: 16,
    }}>
      <h3 style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 20 }}>
        Pipeline Funnel
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {stages.map((stage, i) => (
          <div key={stage.label}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              {/* Label + count */}
              <div style={{ width: 160, flexShrink: 0 }}>
                <span style={{ fontSize: 13, color: '#9CA3AF' }}>{stage.label}</span>
              </div>
              {/* Bar */}
              <div style={{ flex: 1, height: 28, background: '#0D0D0F', borderRadius: 6, overflow: 'hidden', position: 'relative' }}>
                <div style={{
                  height: '100%',
                  width: `${pct(stage.value, maxVal)}%`,
                  background: stage.color,
                  borderRadius: 6,
                  transition: 'width 0.8s cubic-bezier(0.4, 0, 0.2, 1)',
                  opacity: 0.85,
                }} />
              </div>
              {/* Number */}
              <div style={{ width: 80, textAlign: 'right', flexShrink: 0 }}>
                <span style={{ fontSize: 20, fontWeight: 700, color: stage.color, letterSpacing: '-0.03em' }}>
                  {stage.value.toLocaleString()}
                </span>
              </div>
            </div>
            {i < stages.length - 1 && (
              <ConversionArrow
                rate={pct(stages[i + 1].value, stage.value || 1)}
              />
            )}
          </div>
        ))}
      </div>

      {/* Overall conversion */}
      <div style={{
        marginTop: 20, padding: '12px 16px',
        background: '#0D0D0F', borderRadius: 8,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <span style={{ fontSize: 13, color: '#6B7280' }}>Overall conversion</span>
        <span style={{ fontSize: 16, fontWeight: 700, color: '#10B981' }}>
          {pct(added, engagers || 1)}%
          <span style={{ fontSize: 12, color: '#4B5563', fontWeight: 400, marginLeft: 6 }}>
            engager → campaign lead
          </span>
        </span>
      </div>
    </div>
  )
}
