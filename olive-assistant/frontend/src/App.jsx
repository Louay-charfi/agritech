import { useState, useRef, useEffect } from 'react'
import { classifyImage, askQuestion, transcribeAudio } from './api/client.js'
import AudioPlayer from './components/AudioPlayer.jsx'

const WELCOME = {
  id: 0, role: 'bot', loading: false,
  text: 'أهلاً! أنا مساعد الزيتون 🌿\nاسألني على أمراض الزيتون، طرق العلاج، أو موعد التقليم بالدارجة التونسية.\nتقدر تبعث صورة ورقة وتسألني عليها!',
  audio_b64: '', source: '', disease: null, imageUrl: null, refused: false,
}

export default function App() {
  const [messages,     setMessages]     = useState([WELCOME])
  const [input,        setInput]        = useState('')
  const [imgBlob,      setImgBlob]      = useState(null)
  const [imgUrl,       setImgUrl]       = useState(null)
  const [recording,    setRecording]    = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [secs,         setSecs]         = useState(0)
  const [camOpen,      setCamOpen]      = useState(false)

  const recRef   = useRef(null)
  const chunks   = useRef([])
  const timer    = useRef(null)
  const bottom   = useRef(null)
  const fileRef  = useRef(null)
  const videoRef = useRef(null)
  const stream   = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  /* ── Ctrl+V paste image ── */
  useEffect(() => {
    const onPaste = e => {
      const items = Array.from(e.clipboardData?.items || [])
      const imgItem = items.find(i => i.type.startsWith('image/'))
      if (!imgItem) return
      e.preventDefault()
      const blob = imgItem.getAsFile()
      setImgBlob(blob)
      setImgUrl(URL.createObjectURL(blob))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const fmt = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`

  /* ── Voice ── */
  const startRec = async () => {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true })
    chunks.current = []
    const r = new MediaRecorder(s)
    recRef.current = r
    r.ondataavailable = e => { if (e.data.size > 0) chunks.current.push(e.data) }
    r.onstop = async () => {
      s.getTracks().forEach(t => t.stop())
      setTranscribing(true)
      try {
        const blob = new Blob(chunks.current, { type: r.mimeType })
        const { text } = await transcribeAudio(blob)
        setInput(text)
        setTimeout(() => inputRef.current?.focus(), 50)
      } catch { setInput('خطأ في التحويل') }
      finally { setTranscribing(false) }
    }
    r.start(250); setRecording(true); setSecs(0)
    timer.current = setInterval(() => setSecs(s => s + 1), 1000)
  }
  const stopRec = () => { recRef.current?.stop(); clearInterval(timer.current); setRecording(false) }

  /* ── Send ── */
  const send = async () => {
    const text = input.trim()
    if (!text || recording) return
    const uid = Date.now()
    const bid = uid + 1
    setMessages(p => [...p,
      { id: uid, role: 'user',  text, imageUrl: imgUrl },
      { id: bid, role: 'bot',   loading: true, text: '', audio_b64: '', source: '', disease: null, refused: false },
    ])
    setInput(''); const blob = imgBlob; setImgBlob(null); setImgUrl(null)

    try {
      let disease = null
      if (blob) {
        disease = await classifyImage(blob)
        // Stop here if Claude Vision says it's not an olive leaf
        if (disease?.rejected) {
          setMessages(p => p.map(m => m.id !== bid ? m : {
            ...m, loading: false, refused: true,
            text: 'آسف يا صاحبي، هاذي مش صورة ورقة زيتون 🌿\nعاود صوّر ورقة من شجرة الزيتون باش نقدر نساعدك.',
          }))
          return
        }
      }
      const res = await askQuestion(text, disease?.disease_ar || '', disease?.confidence || 0)
      setMessages(p => p.map(m => m.id !== bid ? m : {
        ...m, loading: false,
        text: res.answer, audio_b64: res.audio_b64 || '',
        source: res.source || '', refused: !!res.refused, disease,
      }))
    } catch (e) {
      setMessages(p => p.map(m => m.id !== bid ? m : {
        ...m, loading: false, refused: true, text: `خطأ: ${e.message}`,
      }))
    }
  }

  /* ── Camera ── */
  const openCam = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      stream.current = s; setCamOpen(true)
      setTimeout(() => { if (videoRef.current) videoRef.current.srcObject = s }, 100)
    } catch { fileRef.current?.click() }
  }
  const snap = () => {
    const v = videoRef.current
    const c = document.createElement('canvas')
    c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d').drawImage(v, 0, 0)
    c.toBlob(b => {
      setImgBlob(b); setImgUrl(URL.createObjectURL(b))
      stream.current?.getTracks().forEach(t => t.stop()); setCamOpen(false)
    }, 'image/jpeg', 0.92)
  }
  const closeCam = () => { stream.current?.getTracks().forEach(t => t.stop()); setCamOpen(false) }

  return (
    <div style={S.root}>
      <style>{CSS}</style>

      {/* ── Header ── */}
      <div style={S.header}>
        <div style={S.avatar}>🌿</div>
        <div>
          <div style={S.hname}>مساعد الزيتون</div>
          <div style={S.hstatus}>● متصل الآن</div>
        </div>
      </div>

      {/* ── Messages ── */}
      <div style={S.feed}>
        {messages.map(m => <Bubble key={m.id} m={m} />)}
        <div ref={bottom} />
      </div>

      {/* ── Image preview ── */}
      {imgUrl && (
        <div style={S.preview}>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <img src={imgUrl} style={S.previewImg} alt="" />
            <button style={S.previewX} onClick={() => { setImgBlob(null); setImgUrl(null) }}>✕</button>
          </div>
          <span style={S.previewLabel}>صورة جاهزة للإرسال</span>
        </div>
      )}

      {/* ── Input bar ── */}
      <div style={S.bar}>
        <button style={S.iconBtn} onClick={openCam} title="صورة">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
            <circle cx="12" cy="13" r="4"/>
          </svg>
        </button>

        <button
          style={{ ...S.iconBtn, ...(recording ? S.recActive : {}) }}
          onClick={recording ? stopRec : startRec}
          disabled={transcribing}
          title="تسجيل"
        >
          {transcribing
            ? <span className="spin" style={{ width: 18, height: 18, border: '2.5px solid #ccc', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block' }} />
            : <svg width="20" height="20" viewBox="0 0 24 24" fill={recording ? '#fff' : 'currentColor'}>
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" stroke="currentColor" fill="none" strokeWidth="2"/>
                <line x1="12" y1="19" x2="12" y2="23" stroke="currentColor" strokeWidth="2"/>
                <line x1="8"  y1="23" x2="16" y2="23" stroke="currentColor" strokeWidth="2"/>
              </svg>
          }
        </button>

        <div style={S.inputWrap}>
          {recording && (
            <div style={S.recOverlay}>
              <span style={S.recDot} />
              {fmt(secs)} — جارٍ التسجيل
            </div>
          )}
          <input
            ref={inputRef}
            value={recording ? '' : input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
            placeholder={transcribing ? 'جارٍ التحويل…' : 'اكتب سؤالك…'}
            readOnly={recording || transcribing}
            style={{ ...S.input, color: recording ? 'transparent' : '#111' }}
          />
        </div>

        <button
          style={{ ...S.sendBtn, ...(input.trim() && !recording ? {} : S.sendDisabled) }}
          onClick={send}
          disabled={!input.trim() || recording}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
            <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z"/>
          </svg>
        </button>
      </div>

      {/* ── Camera modal ── */}
      {camOpen && (
        <div style={S.modal}>
          <video ref={videoRef} autoPlay playsInline muted style={S.video} />
          <div style={S.modalBtns}>
            <button style={S.modalBtn} onClick={snap}>📸 التقاط</button>
            <button style={{ ...S.modalBtn, background: '#6b7280' }} onClick={() => fileRef.current?.click()}>📁 من الجهاز</button>
            <button style={{ ...S.modalBtn, background: '#374151' }} onClick={closeCam}>إلغاء</button>
          </div>
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => {
          const f = e.target.files[0]; if (!f) return
          setImgBlob(f); setImgUrl(URL.createObjectURL(f)); e.target.value = ''
        }}
      />
    </div>
  )
}

/* ── Bubble ── */
function Bubble({ m }) {
  const isUser = m.role === 'user'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: isUser ? 'flex-end' : 'flex-start', marginBottom: 4 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, flexDirection: isUser ? 'row-reverse' : 'row' }}>
        {!isUser && <div style={S.botAvatar}>🌿</div>}
        <div style={{ maxWidth: '72vw', display: 'flex', flexDirection: 'column', alignItems: isUser ? 'flex-end' : 'flex-start' }}>
          {isUser && m.imageUrl && (
            <img src={m.imageUrl} style={{ width: 160, borderRadius: '14px 14px 0 0', objectFit: 'cover', display: 'block' }} alt="" />
          )}
          <div style={{
            ...S.bubble,
            background: isUser ? '#2d6a4f' : '#fff',
            color: isUser ? '#fff' : '#111',
            borderRadius: isUser
              ? (m.imageUrl ? '14px 0 14px 14px' : '18px 4px 18px 18px')
              : '4px 18px 18px 18px',
            boxShadow: isUser ? '0 1px 4px rgba(45,106,79,.25)' : '0 1px 4px rgba(0,0,0,.08)',
          }}>
            {m.loading
              ? <span className="dots"><b/><b/><b/></span>
              : <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</span>
            }
          </div>

          {!isUser && m.disease && !m.disease.rejected && (
            <div style={S.tag}>🔬 {m.disease.disease_ar} — {Math.round((m.disease.confidence||0)*100)}%</div>
          )}
          {!isUser && m.source && !m.refused && (
            <div style={S.src}>📚 {m.source}</div>
          )}
          {!isUser && m.audio_b64 && (
            <div style={{ marginTop: 6, width: '100%' }}>
              <AudioPlayer audioB64={m.audio_b64} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Styles ── */
const S = {
  root:       { height: '100dvh', display: 'flex', flexDirection: 'column', background: '#ece5dd', fontFamily: "'Cairo',sans-serif", direction: 'rtl', overflow: 'hidden' },
  header:     { background: '#075e54', color: '#fff', padding: '0.65rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0, boxShadow: '0 1px 3px rgba(0,0,0,.3)' },
  avatar:     { width: 42, height: 42, borderRadius: '50%', background: '#128c7e', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.3rem', flexShrink: 0 },
  hname:      { fontWeight: 700, fontSize: '1rem' },
  hstatus:    { fontSize: '0.72rem', color: '#9de9bf' },
  feed:       { flex: 1, overflowY: 'auto', padding: '1rem 0.75rem', display: 'flex', flexDirection: 'column', gap: 2 },
  botAvatar:  { width: 30, height: 30, borderRadius: '50%', background: '#25d366', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.85rem', flexShrink: 0, marginBottom: 2 },
  bubble:     { padding: '0.5rem 0.85rem', fontSize: '0.95rem', lineHeight: 1.55, display: 'inline-block', maxWidth: '100%', animation: 'pop .18s ease' },
  tag:        { fontSize: '0.72rem', color: '#fff', background: '#25d366', borderRadius: 99, padding: '2px 10px', marginTop: 4, fontWeight: 600 },
  src:        { fontSize: '0.68rem', color: '#888', marginTop: 2 },
  preview:    { padding: '0.4rem 1rem', background: '#fff', borderTop: '1px solid #ddd', display: 'flex', alignItems: 'center', gap: 8 },
  previewImg: { height: 54, borderRadius: 8, objectFit: 'cover', display: 'block' },
  previewX:   { position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 },
  previewLabel: { fontSize: '0.78rem', color: '#666' },
  bar:        { background: '#f0f0f0', padding: '0.5rem 0.6rem', display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, borderTop: '1px solid #ddd' },
  iconBtn:    { width: 42, height: 42, borderRadius: '50%', border: 'none', background: '#075e54', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background .15s' },
  recActive:  { background: '#dc2626', animation: 'pulse 1.2s ease-in-out infinite' },
  inputWrap:  { flex: 1, position: 'relative' },
  input:      { width: '100%', height: 42, border: 'none', borderRadius: 21, padding: '0 1rem', fontSize: '0.92rem', fontFamily: "'Cairo',sans-serif", background: '#fff', direction: 'rtl', outline: 'none' },
  recOverlay: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', gap: 6, paddingRight: '0.75rem', color: '#dc2626', fontSize: '0.85rem', fontWeight: 600, pointerEvents: 'none', paddingLeft: '0.75rem' },
  recDot:     { width: 8, height: 8, borderRadius: '50%', background: '#dc2626', animation: 'pulse 1s ease infinite', flexShrink: 0 },
  sendBtn:    { width: 42, height: 42, borderRadius: '50%', border: 'none', background: '#25d366', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background .15s' },
  sendDisabled: { background: '#aaa', cursor: 'default' },
  modal:      { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.92)', zIndex: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', padding: '1rem' },
  video:      { width: '100%', maxWidth: 480, borderRadius: 12, background: '#000' },
  modalBtns:  { display: 'flex', gap: 10 },
  modalBtn:   { padding: '0.7rem 1.4rem', background: '#25d366', color: '#fff', border: 'none', borderRadius: 10, fontSize: '0.95rem', fontWeight: 700, fontFamily: "'Cairo',sans-serif", cursor: 'pointer' },
}

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; }
::-webkit-scrollbar { width: 4px; }
::-webkit-scrollbar-thumb { background: #ccc; border-radius: 2px; }
@keyframes pop   { from { transform: scale(.92); opacity: 0 } to { transform: scale(1); opacity: 1 } }
@keyframes pulse { 0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,.4)} 50%{box-shadow:0 0 0 10px rgba(220,38,38,0)} }
@keyframes spin  { to { transform: rotate(360deg) } }
@keyframes bounce { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-6px)} }
.spin { animation: spin .7s linear infinite; }
.dots { display: inline-flex; align-items: center; gap: 5px; padding: 4px 2px; }
.dots b { width: 8px; height: 8px; border-radius: 50%; background: #25d366; display: inline-block; animation: bounce 1.2s ease infinite; font-style: normal; }
.dots b:nth-child(2) { animation-delay: .2s; }
.dots b:nth-child(3) { animation-delay: .4s; }
`
