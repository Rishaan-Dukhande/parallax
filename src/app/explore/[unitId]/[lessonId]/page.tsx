'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useRouter } from 'next/navigation'
import { EXPLORERS, hasExplorer } from '@/lib/explorers'
import ExplorerPanel from '@/components/explore/ExplorerPanel'
import { ProjectileSimProvider } from '@/components/explore/ProjectileSimContext'
import { EXPLORER_CSS } from '@/components/explore/explorerStyles'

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

  // Escape closes the explorer, except while typing in a value pill
  // (there Escape just cancels the edit).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      router.push('/galaxy')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router])

  // The overlay covers the viewport; stop the page underneath from scrolling.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  if (!hasExplorer(lessonId)) return null

  const explorer = EXPLORERS[lessonId]
  const stars = userStars[lessonId] ?? 0
  const lessonNum = lessonId % 100

  return (
    <ProjectileSimProvider initial={explorer.defaults}>
      <div className="ex-root" style={{ position: 'fixed', inset: 0, zIndex: 10000, overflow: 'hidden' }}>
        <style>{EXPLORER_CSS}</style>

        <div className="ex-layout">
          <ExplorerPanel
            explorer={explorer}
            unitId={unitId}
            lessonNum={lessonNum}
            stars={stars}
            onStart={() => router.push(`/learn/${unitId}/${lessonId}`)}
          />

          <div className="ex-scene">
            {explorer.model === 'projectile' ? (
              <Projectile3D />
            ) : (
              <div style={{
                position: 'absolute', inset: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexDirection: 'column', gap: 8, color: '#6B7280', background: '#fff',
              }}>
                <div style={{ fontSize: 48, opacity: 0.4 }}>🔭</div>
                <div style={{ fontSize: 15 }}>Interactive simulation coming soon</div>
              </div>
            )}
          </div>
        </div>

        <button
          className="ex-btn ex-lift"
          onClick={() => router.push('/galaxy')}
          aria-label="Close explorer"
          title="Close (Esc)"
          style={{
            position: 'absolute', top: 16, right: 16, zIndex: 2,
            width: 44, height: 44, borderRadius: 22, padding: 0,
            background: '#fff', border: '1px solid #E5E7EB', color: '#111827',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </ProjectileSimProvider>
  )
}
