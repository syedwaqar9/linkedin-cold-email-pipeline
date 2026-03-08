export default function Header() {
  return (
    <div style={{ marginBottom: 40 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: 'linear-gradient(135deg, #5E6AD2 0%, #8B5CF6 100%)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 18, flexShrink: 0,
        }}>
          ⚡
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: '#fff' }}>
          LinkedIn to Cold Email Pipeline
        </h1>
      </div>
      <p style={{ fontSize: 14, color: '#6B7280', lineHeight: 1.6, maxWidth: 600 }}>
        Extract post engagers, find their emails, verify deliverability, and launch campaigns — all in one click.
      </p>
    </div>
  )
}
