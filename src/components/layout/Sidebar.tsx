'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useProgress } from '@/hooks/useProgress'
const NAV_ITEMS = [
  { label: 'Dashboard', href: '/dashboard', icon: '⊞', accent: '#4D8DFF' },
  { label: 'Progress galaxy', href: '/galaxy', icon: '✦', accent: '#00F0FF' },
  { label: 'Quick quiz', href: '/quiz', icon: '🎯', accent: '#FF6F61' },
  { label: 'Missions', href: '/missions', icon: '◎', accent: '#FFB020' },
  { label: 'Leaderboards', href: '/league', icon: '🏆', accent: '#FFD700' },
  { label: 'Research lab', href: '/lab', icon: '⚗', accent: '#2DD4BF' },
  { label: 'Settings', href: '/settings', icon: '⚙', accent: '#8A91A8' },
]

const SANS = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"

// All hover / focus / motion styling lives here so it can use :hover and
// :focus-visible. Accent colour comes from the --accent custom property.
const CSS = `
  .sb-item {
    display: flex; align-items: center; gap: 12px;
    height: 48px; padding: 0 12px 0 8px; margin-bottom: 12px;
    border-radius: 14px; text-decoration: none;
    font-family: ${SANS}; font-size: 15px; font-weight: 500; letter-spacing: normal;
    color: var(--text-secondary); background: transparent;
    transition: background 150ms ease, transform 150ms ease, box-shadow 150ms ease, color 150ms ease;
  }
  .sb-icon {
    width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center; font-size: 16px;
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    transition: box-shadow 150ms ease, background 150ms ease;
  }
  .sb-item:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--text-primary); transform: translateY(-1px);
  }
  .sb-item:hover .sb-icon {
    background: color-mix(in srgb, var(--accent) 28%, transparent);
    box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 65%, transparent);
  }
  .sb-item.active {
    background: linear-gradient(135deg, rgba(14,159,191,0.78), rgba(124,92,255,0.82));
    color: #fff; font-weight: 600;
    box-shadow: 0 4px 18px rgba(124,92,255,0.3), 0 0 14px rgba(0,240,255,0.18);
  }
  .sb-item.active .sb-icon { background: rgba(255,255,255,0.2); color: #fff; }
  .sb-item:focus-visible, .sb-enter:focus-visible, .sb-hamburger:focus-visible {
    outline: 2px solid var(--cyan); outline-offset: 2px;
  }
  .sb-enter {
    position: relative; overflow: hidden; width: 100%; height: 52px;
    border: none; border-radius: 16px; cursor: pointer;
    font-family: ${SANS}; font-size: 16px; font-weight: 700; color: #fff;
    background: linear-gradient(135deg, #0E9FBF, #7C5CFF);
    box-shadow: 0 6px 20px rgba(124,92,255,0.35);
    transition: transform 150ms ease, box-shadow 150ms ease;
  }
  .sb-enter::after {
    content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 45%;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent);
    transform: translateX(-130%) skewX(-20deg); pointer-events: none;
  }
  .sb-enter:hover { transform: translateY(-1px); box-shadow: 0 8px 26px rgba(124,92,255,0.5); }
  .sb-enter:hover::after { animation: sb-shine 0.9s ease; }
  @keyframes sb-shine { to { transform: translateX(330%) skewX(-20deg); } }
  .sb-chip {
    flex: 1; display: flex; align-items: center; gap: 8px;
    padding: 10px 12px; border-radius: 14px; font-family: ${SANS};
  }
  .sb-user {
    display: flex; align-items: center; gap: 12px; padding: 10px 12px;
    border-radius: 16px; background: rgba(255,255,255,0.04); border: 1px solid var(--border);
  }
  @media (prefers-reduced-motion: reduce) {
    .sb-item, .sb-icon, .sb-enter { transition: none !important; }
    .sb-item:hover, .sb-enter:hover { transform: none !important; }
    .sb-enter:hover::after { animation: none !important; }
  }
`

export default function Sidebar() {
  const pathname = usePathname()
  const { progress, loading } = useProgress()
  const [mobileOpen, setMobileOpen] = useState(false)
  // Debug — remove later
  if (typeof window !== 'undefined') {
    window.addEventListener('progress-updated', (e: Event) => {
      console.log('Sidebar received progress update:', (e as CustomEvent).detail)
    })
  }
  return (
    <>
    <style>{CSS}</style>
    <button
      className="hamburger-btn sb-hamburger"
      aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
      onClick={() => setMobileOpen(o => !o)}
      style={{ position: 'fixed', top: 14, left: 14, zIndex: 60, width: 40, height: 40, background: 'var(--bg-sidebar)', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--cyan)', fontSize: 18, cursor: 'pointer' }}
    >
      {mobileOpen ? '✕' : '☰'}
    </button>
    {mobileOpen && <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />}
    <aside className={`app-sidebar ${mobileOpen ? 'mobile-open' : ''}`} style={{ width: 'var(--sidebar-width)', minHeight: '100vh', background: 'var(--bg-sidebar)', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', position: 'fixed', top: 0, left: 0, zIndex: 50 }}>
      <div style={{ padding: '28px 24px 20px' }}>
        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--cyan)', letterSpacing: 3, textShadow: '0 0 20px var(--cyan-glow)', fontFamily: 'Orbitron, monospace' }}>PARALLAX</div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', letterSpacing: 'normal', marginTop: 4, fontFamily: SANS }}>Level 42 navigator</div>
      </div>
      <div style={{ height: 1, background: 'var(--border)', margin: '0 16px 20px' }} />
      <nav style={{ flex: 1, padding: '0 12px' }} aria-label="Main">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`sb-item${isActive ? ' active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              style={{ ['--accent' as string]: item.accent }}
              onClick={() => setMobileOpen(false)}
            >
              <span className="sb-icon" aria-hidden="true">{item.icon}</span>
              {item.label}
            </Link>
          )
        })}
      </nav>
      <div style={{ padding: '0 16px 20px' }}>
        <button className="sb-enter">Enter Parallax</button>
      </div>
      <div style={{ height: 1, background: 'var(--border)', margin: '0 16px 16px' }} />
      <div style={{ padding: '0 16px 12px', display: 'flex', gap: 12 }}>
        <div className="sb-chip" style={{ background: 'rgba(255,215,0,0.10)', border: '1px solid rgba(255,215,0,0.28)' }}>
          <span style={{ fontSize: 16 }}>🪙</span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#FFD700', lineHeight: 1.1 }}>{loading ? '…' : progress.coins.toLocaleString()}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>Coins</div>
          </div>
        </div>
        <div className="sb-chip" style={{ background: 'var(--cyan-dim)', border: '1px solid rgba(0,240,255,0.35)' }}>
          <span style={{ fontSize: 16 }}>⚡</span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--cyan)', lineHeight: 1.1 }}>{loading ? '…' : progress.xp.toLocaleString()}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>XP</div>
          </div>
        </div>
      </div>
      <div style={{ padding: '0 16px', marginBottom: 16 }}>
        <div className="sb-user">
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--cyan-dim)', border: '1px solid var(--cyan)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>🛡</div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', fontFamily: SANS }}>Sandeep</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontFamily: SANS }}>Senior navigator</div>
          </div>
        </div>
      </div>
      <div style={{ padding: '0 16px 24px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {['System status', 'Help'].map(label => (
          <div key={label} style={{ fontSize: 12, color: 'var(--text-muted)', letterSpacing: 'normal', fontFamily: SANS, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: label === 'System status' ? 'var(--green)' : 'var(--text-muted)', boxShadow: label === 'System status' ? '0 0 6px var(--green)' : 'none' }} />
            {label}
          </div>
        ))}
      </div>
    </aside>
    </>
  )
}
