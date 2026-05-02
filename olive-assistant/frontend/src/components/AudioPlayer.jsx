import { useEffect, useRef, useState } from 'react'

const css = `
@keyframes sz-wave {
  0%,100% { transform: scaleY(0.3); }
  50%     { transform: scaleY(1); }
}
.sz-bar {
  width: 3px; border-radius: 2px;
  background: #7A9E6B;
  animation: sz-wave .9s ease-in-out infinite;
}
.sz-bar:nth-child(2) { animation-delay: .12s; }
.sz-bar:nth-child(3) { animation-delay: .24s; }
.sz-bar:nth-child(4) { animation-delay: .36s; }
.sz-bar:nth-child(5) { animation-delay: .48s; }
`

export default function AudioPlayer({ audioB64 }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!audioB64) return
    const bytes = atob(audioB64)
    const arr   = new Uint8Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i)
    const blob  = new Blob([arr], { type: 'audio/mpeg' })
    const url   = URL.createObjectURL(blob)
    const audio = audioRef.current
    audio.src = url
    audio.play().then(() => setPlaying(true)).catch(() => {})
    return () => URL.revokeObjectURL(url)
  }, [audioB64])

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) { audio.play(); setPlaying(true) }
    else              { audio.pause(); setPlaying(false) }
  }

  if (!audioB64) return null

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '.75rem',
      padding: '.55rem .9rem',
      background: 'rgba(122,158,107,.1)',
      border: '1px solid rgba(122,158,107,.2)',
      borderRadius: 12,
    }}>
      <style>{css}</style>
      <button onClick={toggle} style={{
        width: 32, height: 32, borderRadius: '50%',
        border: 'none',
        background: 'linear-gradient(135deg,#2C3A1E,#7A9E6B)',
        color: '#F5F0E8', fontSize: '.85rem',
        cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
        boxShadow: '0 0 0 2px rgba(122,158,107,.25)',
      }}>
        {playing ? '⏸' : '▶'}
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: '3px', height: 22 }}>
        {playing
          ? [1,2,3,4,5].map(i => <div key={i} className="sz-bar" style={{ height: 16 }} />)
          : [1,2,3,4,5].map(i => <div key={i} style={{ width: 3, height: 4, background: 'rgba(122,158,107,.3)', borderRadius: 2 }} />)
        }
      </div>

      <span style={{ fontSize: '.75rem', color: 'rgba(245,240,232,.5)', fontFamily: 'Cairo,sans-serif' }}>
        استمع للإجابة
      </span>

      <audio ref={audioRef} onEnded={() => setPlaying(false)} style={{ display: 'none' }} />
    </div>
  )
}
