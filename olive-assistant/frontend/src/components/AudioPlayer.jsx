import { useEffect, useRef, useState } from 'react'

const css = `
@keyframes wave {
  0%,100% { transform: scaleY(0.4) }
  50%      { transform: scaleY(1.0) }
}
.bar { width:4px; border-radius:2px; background:#40916c; animation: wave 1s ease-in-out infinite; }
.bar:nth-child(2) { animation-delay:.1s }
.bar:nth-child(3) { animation-delay:.2s }
.bar:nth-child(4) { animation-delay:.3s }
.bar:nth-child(5) { animation-delay:.4s }
`

export default function AudioPlayer({ audioB64 }) {
  const audioRef = useRef(null)
  const urlRef   = useRef(null)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!audioB64) return

    const bytes  = atob(audioB64)
    const arr    = new Uint8Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i)
    const blob   = new Blob([arr], { type: 'audio/mpeg' })
    const url    = URL.createObjectURL(blob)
    urlRef.current = url

    const audio = audioRef.current
    audio.src = url
    audio.play().then(() => setPlaying(true)).catch(() => {})

    return () => { URL.revokeObjectURL(url) }
  }, [audioB64])

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) { audio.play(); setPlaying(true) }
    else              { audio.pause(); setPlaying(false) }
  }

  if (!audioB64) return null

  return (
    <div style={{ display:'flex', alignItems:'center', gap:'0.85rem', padding:'0.75rem 1rem', background:'#d8f3dc', borderRadius:'12px' }}>
      <style>{css}</style>
      <button
        onClick={toggle}
        style={{ width:'44px', height:'44px', borderRadius:'50%', border:'none', background:'#2d6a4f', color:'#fff', fontSize:'1.2rem', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}
      >
        {playing ? '⏸' : '▶'}
      </button>

      {/* Waveform animation */}
      <div style={{ display:'flex', alignItems:'center', gap:'3px', height:'28px' }}>
        {playing
          ? [1,2,3,4,5].map(i => <div key={i} className="bar" style={{ height:'20px' }} />)
          : [1,2,3,4,5].map(i => <div key={i} style={{ width:'4px', height:'6px', background:'#74c69d', borderRadius:'2px' }} />)
        }
      </div>

      <span style={{ fontSize:'0.82rem', color:'#1b4332', fontFamily:'Cairo,sans-serif' }}>
        استمع للإجابة
      </span>

      <audio
        ref={audioRef}
        onEnded={() => setPlaying(false)}
        style={{ display:'none' }}
      />
    </div>
  )
}
