import { useState, useRef } from 'react'
import { transcribeAudio } from '../api/client.js'

const styles = {
  wrap:       { display:'flex', flexDirection:'column', gap:'0.75rem', alignItems:'center' },
  micBtn:     { width:'80px', height:'80px', borderRadius:'50%', border:'none', background:'#2d6a4f', color:'#fff', fontSize:'2rem', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', transition:'background 0.2s', minHeight:'80px' },
  micRecording:{ background:'#dc2626', animation:'pulse 1.2s ease-in-out infinite' },
  label:      { fontSize:'0.9rem', color:'#374151', fontWeight:600, textAlign:'center' },
  timer:      { fontSize:'0.8rem', color:'#6b7280', fontVariantNumeric:'tabular-nums' },
  textarea:   { width:'100%', minHeight:'70px', border:'1.5px solid #d1d5db', borderRadius:'10px', padding:'0.65rem', fontSize:'0.95rem', fontFamily:'Cairo,sans-serif', resize:'vertical', direction:'rtl', textAlign:'right', background:'#f9fafb' },
  spinner:    { width:'18px', height:'18px', border:'2.5px solid #d1d5db', borderTopColor:'#2d6a4f', borderRadius:'50%', animation:'spin 0.7s linear infinite' },
  row:        { display:'flex', alignItems:'center', gap:'0.5rem', fontSize:'0.85rem', color:'#6b7280' },
}

const css = `
@keyframes pulse { 0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,.4)} 50%{box-shadow:0 0 0 14px rgba(220,38,38,0)} }
@keyframes spin  { to{transform:rotate(360deg)} }
`

export default function VoiceRecorder({ onTranscript }) {
  const [recording,     setRecording]     = useState(false)
  const [transcribing,  setTranscribing]  = useState(false)
  const [transcript,    setTranscript]    = useState('')
  const [seconds,       setSeconds]       = useState(0)
  const recorderRef = useRef(null)
  const chunksRef   = useRef([])
  const timerRef    = useRef(null)

  const fmt = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`

  const start = async () => {
    const stream   = await navigator.mediaDevices.getUserMedia({ audio: true })
    chunksRef.current = []
    const recorder = new MediaRecorder(stream)
    recorderRef.current = recorder

    recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data) }
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop())
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType })
      setTranscribing(true)
      try {
        const { text } = await transcribeAudio(blob)
        setTranscript(text)
        onTranscript(text)
      } catch {
        setTranscript('خطأ في التحويل — حاول مرة أخرى')
      } finally {
        setTranscribing(false)
      }
    }

    recorder.start(250)
    setRecording(true)
    setSeconds(0)
    timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000)
  }

  const stop = () => {
    recorderRef.current?.stop()
    clearInterval(timerRef.current)
    setRecording(false)
  }

  return (
    <div style={styles.wrap}>
      <style>{css}</style>
      <button
        style={{ ...styles.micBtn, ...(recording ? styles.micRecording : {}) }}
        onClick={recording ? stop : start}
        disabled={transcribing}
      >
        {transcribing ? '…' : recording ? '⏹' : '🎤'}
      </button>

      {recording && (
        <div style={styles.row}>
          <div style={styles.spinner} />
          <span style={styles.timer}>{fmt(seconds)}</span>
          <span>جارٍ التسجيل…</span>
        </div>
      )}

      {transcribing && (
        <div style={styles.row}>
          <div style={styles.spinner} />
          <span>جارٍ التحويل…</span>
        </div>
      )}

      {!recording && !transcribing && (
        <p style={styles.label}>{transcript ? 'اضغط لإعادة التسجيل' : 'اضغط وتكلّم بالدارجة'}</p>
      )}

      {transcript && (
        <textarea
          style={styles.textarea}
          value={transcript}
          onChange={e => { setTranscript(e.target.value); onTranscript(e.target.value) }}
          placeholder="النص يظهر هنا — يمكن تعديله"
        />
      )}
    </div>
  )
}
