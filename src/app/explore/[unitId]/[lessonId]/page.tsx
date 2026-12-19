'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useRouter } from 'next/navigation'
import Sidebar from '@/components/layout/Sidebar'
import TopBar from '@/components/layout/TopBar'
import { EXPLORERS, UNIT_NAMES, hasExplorer } from '@/lib/explorers'

// Three.js uses browser-only WebGL APIs and must be excluded from SSR.
const Projectile3D = dynamic(
  () => import('@/components/explore/Projectile3D'),
  { ssr: false },
)

async function fetchUserStars(): Promise<Record<number, number>> {
  try {
    const res = await fetch('/api/progress/stars')
    if (!res.ok) return {}
    return await res.json()
  } catch {
    return {}
  }
}

export default function ExplorePage() {
  const params = useParams()
  const router = useRouter()
  const unitId = Number(params.unitId)
  const lessonId = Number(params.lessonId)

  const [userStars, setUserStars] = useState<Record<number, number>>({})

  useEffect(() => {
    fetchUserStars().then(setUserStars)
  }, [])

  // Redirect if no explorer exists for this lesson
  useEffect(() => {
    if (!hasExplorer(lessonId)) {
      router.replace(`/learn/${unitId}/${lessonId}`)
    }
  }, [lessonId, unitId, router])

  if (!hasExplorer(lessonId)) return null

  const explorer = EXPLORERS[lessonId]
  const unitName = UNIT_NAMES[unitId] ?? `Unit ${unitId}`
  const stars = userStars[lessonId] ?? 0
  const lessonNum = lessonId % 100

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-base)' }}>
      <Sidebar />
      <main style={{ marginLeft: 'var(--sidebar-width)', flex: 1, display: 'flex', flexDirection: 'column' }}>
        <TopBar title="EXPLORER" activeTab="Velocity" />

        <div className="theme-lab" style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '24px 28px', gap: 20, background: 'var(--bg-base)' }}>

          {/* Breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
            <a
              href="/galaxy"
              style={{ color: 'var(--cyan)', textDecoration: 'none', letterSpacing: 1 }}
            >
              Galaxy
            </a>
            <span style={{ color: 'var(--border-hi)' }}>/</span>
            <span style={{ letterSpacing: 1 }}>{unitName}</span>
            <span style={{ color: 'var(--border-hi)' }}>/</span>
            <span style={{ color: 'var(--text-primary)', letterSpacing: 1 }}>{explorer.title}</span>
          </div>

          {/* Two-column layout */}
          <div className="explore-body" style={{
            flex: 1,
            display: 'flex',
            gap: 20,
            flexDirection: 'row',
            flexWrap: 'wrap',
          }}>

            {/* Model area */}
            <div style={{
              flex: '1 1 400px',
              minHeight: 400,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              boxShadow: '0 1px 3px rgba(15,23,42,0.08)',
              display: 'flex',
              flexDirection: 'column',
            }}>
              {explorer.model === 'projectile' ? (
                <Projectile3D />
              ) : (
                <div style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'column',
                  gap: 12,
                }}>
                  <div style={{ fontSize: 48, opacity: 0.3 }}>🔭</div>
                  <div style={{
                    fontSize: 11,
                    fontFamily: 'JetBrains Mono, monospace',
                    color: 'var(--text-muted)',
                    letterSpacing: 2,
                    textTransform: 'uppercase',
                  }}>
                    Model: {explorer.model}
                  </div>
                  <div style={{
                    fontSize: 10,
                    color: 'var(--border-hi)',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}>
                    Interactive simulation coming soon
                  </div>
                </div>
              )}
            </div>

            {/* Side panel */}
            <div className="explore-panel" style={{
              width: 280,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}>

              {/* Lesson card */}
              <div className="glass-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{
                  fontSize: 10,
                  fontFamily: 'JetBrains Mono, monospace',
                  color: 'var(--text-muted)',
                  letterSpacing: 2,
                }}>
                  LESSON {unitId}.{lessonNum}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {explorer.title}
                </div>

                {/* Star rating */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[1, 2, 3].map(n => (
                      <span
                        key={n}
                        style={{
                          fontSize: 18,
                          color: n <= stars ? 'var(--cyan)' : 'var(--border-hi)',
                          filter: n <= stars ? 'drop-shadow(0 0 4px var(--cyan-glow))' : 'none',
                        }}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                    {stars}/3
                  </span>
                </div>
              </div>

              {/* Continue button */}
              <button
                onClick={() => router.push(`/learn/${unitId}/${lessonId}`)}
                style={{
                  width: '100%',
                  padding: '14px',
                  background: 'var(--cyan)',
                  border: 'none',
                  borderRadius: 4,
                  color: 'var(--bg-base)',
                  fontSize: 13,
                  fontWeight: 900,
                  letterSpacing: 2,
                  fontFamily: 'JetBrains Mono, monospace',
                  cursor: 'pointer',
                  boxShadow: '0 0 20px var(--cyan-glow)',
                }}
              >
                CONTINUE TO LESSON →
              </button>
            </div>
          </div>
        </div>

        {/* Mobile stacking: model first, panel below at <768px */}
        <style>{`
          @media (max-width: 767px) {
            .explore-body {
              flex-direction: column !important;
            }
            .explore-panel {
              width: 100% !important;
            }
          }
        `}</style>
      </main>
    </div>
  )
}
