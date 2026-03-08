import type { StepStatus } from '../types'

interface Props {
  number: number
  title: string
  status: StepStatus
  children?: React.ReactNode
}

const statusColors: Record<StepStatus, string> = {
  pending: '#374151',
  running: '#5E6AD2',
  done: '#10B981',
  error: '#EF4444',
}

const statusLabels: Record<StepStatus, string> = {
  pending: 'Waiting',
  running: 'Running',
  done: 'Done',
  error: 'Error',
}

function StatusDot({ status }: { status: StepStatus }) {
  const color = statusColors[status]
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <span style={{
        width: 8, height: 8, borderRadius: '50%',
        background: color,
        boxShadow: status === 'running' ? `0 0 8px ${color}` : undefined,
        flexShrink: 0,
        animation: status === 'running' ? 'pulse 1.5s ease-in-out infinite' : undefined,
      }} />
      <span style={{ fontSize: 12, color, fontWeight: 500 }}>
        {statusLabels[status]}
      </span>
    </span>
  )
}

export default function StepCard({ number, title, status, children }: Props) {
  const isPending = status === 'pending'
  return (
    <div
      className={status !== 'pending' ? 'fade-in' : undefined}
      style={{
        background: '#111113',
        border: `1px solid ${status === 'running' ? 'rgba(94,106,210,0.4)' : status === 'done' ? 'rgba(16,185,129,0.2)' : status === 'error' ? 'rgba(239,68,68,0.3)' : '#1E1E24'}`,
        borderRadius: 12,
        overflow: 'hidden',
        opacity: isPending ? 0.4 : 1,
        transition: 'opacity 0.3s, border-color 0.3s',
        marginBottom: 16,
      }}
    >
      {/* Step header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '14px 20px',
        borderBottom: status !== 'pending' && children ? '1px solid #1A1A20' : undefined,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 8,
            background: isPending ? '#1A1A20' : statusColors[status],
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 12, fontWeight: 700, color: isPending ? '#374151' : '#fff',
            flexShrink: 0,
            transition: 'background 0.3s',
          }}>
            {status === 'done' ? '✓' : number}
          </div>
          <span style={{ fontSize: 14, fontWeight: 600, color: isPending ? '#4B5563' : '#fff' }}>
            {title}
          </span>
        </div>
        <StatusDot status={status} />
      </div>

      {/* Content */}
      {!isPending && children && (
        <div style={{ padding: 20 }}>
          {children}
        </div>
      )}
    </div>
  )
}

// ---- sub-components used inside step cards ----

export function ProgressBar({ current, total, label }: { current: number; total: number; label: string }) {
  const pct = total > 0 ? Math.round((current / total) * 100) : 0
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 13, color: '#9CA3AF' }}>{label}</span>
        <span style={{ fontSize: 13, color: '#5E6AD2', fontWeight: 600 }}>
          {current}/{total} ({pct}%)
        </span>
      </div>
      <div style={{ height: 4, background: '#1E1E24', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: `${pct}%`,
          background: 'linear-gradient(90deg, #5E6AD2, #8B5CF6)',
          borderRadius: 4,
          transition: 'width 0.3s ease',
        }} />
      </div>
    </div>
  )
}

export function SummaryLine({ icon, text, color = '#9CA3AF' }: { icon: string; text: string; color?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
      <span>{icon}</span>
      <span style={{ fontSize: 13, color }}>{text}</span>
    </div>
  )
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <span style={{
      display: 'inline-block',
      width: size, height: size,
      border: `2px solid #1E1E24`,
      borderTopColor: '#5E6AD2',
      borderRadius: '50%',
      animation: 'spin 0.8s linear infinite',
    }} />
  )
}
