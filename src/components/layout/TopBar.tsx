'use client'
import { useRouter } from 'next/navigation'

// The tabs correspond to AP science subjects Parallax will eventually cover:
// Velocity  → AP Physics C: Mechanics (current — kinematics, forces, energy)
// Mass      → AP Physics C: Electricity & Magnetism (E&M fields, circuits)
// Energy    → AP Chemistry (thermodynamics, reactions, equilibrium)
// Entropy   → AP Thermodynamics / Statistical Mechanics (advanced, future)

const SANS = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"

const CSS = `
  .tb-seg {
    display: flex; align-items: center; gap: 2px; padding: 4px;
    border-radius: 999px; border: 1px solid var(--border);
    background: rgba(255,255,255,0.04);
  }
  .tb-tab {
    display: inline-flex; align-items: center; gap: 6px;
    height: 32px; padding: 0 14px; border: none; border-radius: 999px;
    background: transparent; color: var(--text-secondary);
    font-family: ${SANS}; font-size: 14px; font-weight: 500; letter-spacing: normal;
    cursor: pointer; transition: background 150ms ease, color 150ms ease;
  }
  button.tb-tab:hover { background: rgba(255,255,255,0.08); color: var(--text-primary); }
  .tb-tab.active, button.tb-tab.active:hover {
    background: linear-gradient(135deg, rgba(14,159,191,0.85), rgba(124,92,255,0.88));
    color: #fff; font-weight: 600; box-shadow: 0 2px 12px rgba(124,92,255,0.35);
  }
  .tb-soon { opacity: 0.5; cursor: default; }
  .tb-badge {
    font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 999px;
    background: rgba(255,255,255,0.12); color: var(--text-muted);
  }
  .tb-round {
    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    border: 1px solid var(--border-hi); background: rgba(255,255,255,0.05);
    font-size: 17px; cursor: pointer;
    transition: box-shadow 150ms ease, background 150ms ease, border-color 150ms ease;
  }
  .tb-avatar { background: var(--cyan-dim); border-color: var(--cyan); }
  .tb-round:hover {
    background: rgba(0,240,255,0.14); border-color: var(--cyan);
    box-shadow: 0 0 14px rgba(0,240,255,0.45);
  }
  .tb-tab:focus-visible, .tb-round:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) {
    .tb-tab, .tb-round { transition: none !important; }
  }
`

export default function TopBar({
  title,
  subtitle,
  sans = false,
  activeTab = 'Velocity'
}: {
  title: string
  subtitle?: string
  /** Use the sentence-case sans style instead of the mono caps style. */
  sans?: boolean
  activeTab?: string
}) {
  const router = useRouter()
  const TABS = [
    { label: 'Velocity', subject: 'AP Physics C: Mechanics', available: true, href: '/galaxy' },
    { label: 'Mass', subject: 'AP Physics C: E&M', available: false, href: '#' },
    { label: 'Energy', subject: 'AP Chemistry', available: false, href: '#' },
    { label: 'Entropy', subject: 'AP Thermodynamics', available: false, href: '#' },
  ]

  return (
    <div className="app-topbar" style={{
      borderBottom: '1px solid var(--border)',
      padding: '0 40px',
      height: 56,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      background: 'var(--bg-sidebar)',
      position: 'sticky',
      top: 0,
      zIndex: 40,
    }}>
      <style>{CSS}</style>

      {/* LEFT: Page title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 6, height: 6, borderRadius: '50%',
          background: 'var(--cyan)',
          boxShadow: '0 0 6px var(--cyan)',
        }} />
        {sans ? (
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', fontFamily: SANS, letterSpacing: 'normal' }}>
              {title}
            </span>
            {subtitle && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: SANS, letterSpacing: 'normal' }}>
                {subtitle}
              </span>
            )}
          </div>
        ) : (
          <span style={{
            fontSize: 13,
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: 2,
            fontFamily: 'JetBrains Mono, monospace',
          }}>
            {title}
          </span>
        )}
      </div>

      {/* RIGHT: Subject tabs + icons */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="tb-seg" role="tablist" aria-label="Subject">
          {TABS.map(tab => {
            const isActive = tab.label === activeTab
            if (!tab.available) {
              // "Soon" items are dimmed, not focusable and not clickable.
              return (
                <span
                  key={tab.label}
                  role="tab"
                  aria-disabled="true"
                  className="tb-tab tb-soon topbar-tab-soon"
                  title={`${tab.subject} — Coming soon`}
                >
                  {tab.label}
                  <span className="tb-badge">Soon</span>
                </span>
              )
            }
            return (
              <button
                key={tab.label}
                role="tab"
                aria-selected={isActive}
                className={`tb-tab${isActive ? ' active' : ''}`}
                title={tab.subject}
                onClick={() => router.push(tab.href)}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Bell */}
        <button className="tb-round" title="Notifications" aria-label="Notifications">🔔</button>

        {/* Profile */}
        <button className="tb-round tb-avatar" title="Profile" aria-label="Profile" onClick={() => router.push('/settings')}>
          👤
        </button>
      </div>
    </div>
  )
}
