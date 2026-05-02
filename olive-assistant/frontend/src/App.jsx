import { useState, useRef, useEffect } from 'react'
import { classifyImage, askQuestion, transcribeAudio } from './api/client.js'
import AudioPlayer from './components/AudioPlayer.jsx'

const WELCOME = {
  id: 0, role: 'bot', loading: false,
  text: 'أهلاً! أنا سماني زيتوني 🌿\nاسألني على أمراض الزيتون، طرق العلاج، أو موعد التقليم بالدارجة التونسية.\nتقدر تبعث صورة ورقة وتسألني عليها!',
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

  useEffect(() => {
    const onPaste = e => {
      const items = Array.from(e.clipboardData?.items || [])
      const imgItem = items.find(i => i.type.startsWith('image/'))
      if (!imgItem) return
      e.preventDefault()
      const blob = imgItem.getAsFile()
      setImgBlob(blob); setImgUrl(URL.createObjectURL(blob))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const fmt = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`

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

  const send = async () => {
    const text = input.trim()
    if (!text || recording) return
    const uid = Date.now(); const bid = uid + 1
    setMessages(p => [...p,
      { id: uid, role: 'user', text, imageUrl: imgUrl },
      { id: bid, role: 'bot', loading: true, text: '', audio_b64: '', source: '', disease: null, refused: false },
    ])
    setInput(''); const blob = imgBlob; setImgBlob(null); setImgUrl(null)
    try {
      let disease = null
      if (blob) {
        disease = await classifyImage(blob)
        if (disease?.rejected) {
          setMessages(p => p.map(m => m.id !== bid ? m : {
            ...m, loading: false, refused: true,
            text: 'آسف يا صاحبي، هاذي مش صورة ورقة زيتون 🌿\nعاود صوّر ورقة من شجرة الزيتون باش نقدر نساعدك.',
          })); return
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

  const now = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

  return (
    <div style={S.root}>
      <style>{CSS}</style>

      {/* ── Header — exact .chat-win-header style from landing ── */}
      <div style={S.header}>
        <div style={S.avatar}>
          <img src="/logo.png" alt="Samaani" style={{ width: 42, height: 42, objectFit: 'contain', borderRadius: '50%' }} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={S.hname}>سماني زيتوني</div>
          <div style={S.hstatus}>
            <span style={S.statusDot} />
            متصل الآن
          </div>
        </div>
        <a href="http://127.0.0.1:5500/olive-assistant/samaani-landing.html" target="_blank" style={S.homeBtn} title="الصفحة الرئيسية">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
        </a>
      </div>

      {/* ── Messages ── */}
      <div style={S.feed}>
        {messages.map(m => <Bubble key={m.id} m={m} time={now()} />)}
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

      {/* ── Input bar — exact .chat-input-bar style from landing ── */}
      <div style={S.bar}>
        <button style={S.iconBtn} onClick={openCam} title="صورة">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
            ? <span className="sz-spin" />
            : <svg width="16" height="16" viewBox="0 0 24 24" fill={recording ? '#F5F0E8' : '#7A9E6B'}>
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" stroke={recording ? '#F5F0E8' : '#7A9E6B'} fill="none" strokeWidth="2"/>
                <line x1="12" y1="19" x2="12" y2="23" stroke={recording ? '#F5F0E8' : '#7A9E6B'} strokeWidth="2"/>
                <line x1="8"  y1="23" x2="16" y2="23" stroke={recording ? '#F5F0E8' : '#7A9E6B'} strokeWidth="2"/>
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
            placeholder={transcribing ? 'جارٍ التحويل…' : 'اكتب سؤالك هنا… أو بالفرنسية'}
            readOnly={recording || transcribing}
            style={{ ...S.input, color: recording ? 'transparent' : 'rgba(245,240,232,.9)' }}
          />
        </div>

        <button
          style={{ ...S.sendBtn, ...(input.trim() && !recording ? {} : S.sendDisabled) }}
          onClick={send}
          disabled={!input.trim() || recording}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="#FDFAF4">
            <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z"/>
          </svg>
        </button>
      </div>

      {camOpen && (
        <div style={S.modal}>
          <video ref={videoRef} autoPlay playsInline muted style={S.video} />
          <div style={S.modalBtns}>
            <button style={S.modalBtn} onClick={snap}>📸 التقاط</button>
            <button style={{ ...S.modalBtn, background: 'rgba(122,158,107,.3)' }} onClick={() => fileRef.current?.click()}>📁 من الجهاز</button>
            <button style={{ ...S.modalBtn, background: 'rgba(245,240,232,.08)' }} onClick={closeCam}>إلغاء</button>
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

/* ── Bubble — mirrors landing page .msg-bot / .msg-user exactly ── */
function Bubble({ m }) {
  const isUser = m.role === 'user'
  const t = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return (
    <div className={`sz-msg sz-msg-${m.role}`}>
      {!isUser && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
          <div style={S.botIcon}>
            <img src="/logo.png" alt="" style={{ width: 18, height: 18, objectFit: 'contain', borderRadius: '50%' }} />
          </div>
          <span style={S.botName}>Samaani</span>
        </div>
      )}

      {isUser && m.imageUrl && (
        <img src={m.imageUrl} style={{ width: 160, borderRadius: '12px 12px 0 0', objectFit: 'cover', display: 'block', marginBottom: -2 }} alt="" />
      )}

      <div style={{
        padding: '.65rem .95rem',
        borderRadius: 16,
        fontSize: '.88rem',
        lineHeight: 1.6,
        display: 'inline-block',
        maxWidth: '100%',
        animation: 'sz-msg-in .3s ease forwards',
        ...(isUser ? {
          background: '#7A9E6B',
          color: '#FDFAF4',
          borderBottomRightRadius: m.imageUrl ? 16 : 4,
        } : {
          background: 'rgba(122,158,107,.15)',
          color: '#F5F0E8',
          borderBottomLeftRadius: 4,
        }),
      }}>
        {m.loading
          ? <span className="sz-typing"><span/><span/><span/></span>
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
        <div style={{ marginTop: 6 }}><AudioPlayer audioB64={m.audio_b64} /></div>
      )}

      <div style={{ fontSize: '.62rem', color: 'rgba(245,240,232,.3)', marginTop: 3, padding: '0 .3rem', textAlign: isUser ? 'right' : 'left' }}>{t}</div>
    </div>
  )
}

/* ── Styles ── */
const S = {
  root: {
    height: '100dvh', display: 'flex', flexDirection: 'column',
    background: '#1A2010',
    fontFamily: "'DM Sans','Cairo',sans-serif",
    direction: 'rtl', overflow: 'hidden',
  },
  /* .chat-win-header */
  header: {
    display: 'flex', alignItems: 'center', gap: '.75rem',
    padding: '.9rem 1.2rem',
    borderBottom: '1px solid rgba(122,158,107,.15)',
    flexShrink: 0,
    background: 'rgba(26,32,16,.8)',
    backdropFilter: 'blur(10px)',
  },
  /* .chat-win-avatar */
  avatar: {
    width: 42, height: 42, borderRadius: '50%',
    overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
    boxShadow: '0 0 0 3px rgba(122,158,107,.2)',
    background: 'transparent',
  },
  /* .chat-win-name */
  hname: {
    fontFamily: "'Playfair Display',serif",
    fontWeight: 600, fontSize: '.95rem', color: '#F5F0E8',
  },
  /* .chat-win-status */
  hstatus: {
    fontSize: '.7rem', color: '#7A9E6B',
    display: 'flex', alignItems: 'center', gap: 5, marginTop: 2,
  },
  statusDot: {
    width: 6, height: 6, borderRadius: '50%',
    background: '#7A9E6B', display: 'inline-block', flexShrink: 0,
    animation: 'sz-pulse-dot 2s ease-in-out infinite',
  },
  homeBtn: {
    width: 34, height: 34, borderRadius: '50%',
    background: 'rgba(122,158,107,.1)',
    border: '1px solid rgba(122,158,107,.2)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#7A9E6B', textDecoration: 'none', flexShrink: 0,
    transition: 'all .2s',
  },
  /* .chat-messages */
  feed: {
    flex: 1, overflowY: 'auto',
    display: 'flex', flexDirection: 'column', gap: '.75rem',
    padding: '1rem 1.1rem',
  },
  botIcon: {
    width: 18, height: 18, borderRadius: '50%',
    background: 'linear-gradient(135deg,#2C3A1E,#7A9E6B)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: '.6rem', flexShrink: 0,
  },
  botName: { fontSize: '.68rem', color: '#7A9E6B', fontWeight: 600 },
  tag: {
    display: 'inline-block',
    fontSize: '.7rem', fontWeight: 700,
    background: 'rgba(212,168,71,.15)',
    color: '#D4A847',
    border: '1px solid rgba(212,168,71,.25)',
    borderRadius: 50, padding: '2px 10px', marginTop: 5,
  },
  src: { fontSize: '.65rem', color: 'rgba(245,240,232,.35)', marginTop: 3 },
  /* image preview bar */
  preview: {
    padding: '.4rem 1rem',
    background: 'rgba(122,158,107,.08)',
    borderTop: '1px solid rgba(122,158,107,.12)',
    display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
  },
  previewImg: { height: 48, borderRadius: 8, objectFit: 'cover', display: 'block', border: '1px solid rgba(122,158,107,.2)' },
  previewX: {
    position: 'absolute', top: -6, right: -6,
    background: '#C4763A', color: '#fff', border: 'none',
    borderRadius: '50%', width: 18, height: 18, fontSize: 10,
    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
  },
  previewLabel: { fontSize: '.73rem', color: 'rgba(245,240,232,.4)', fontFamily: "'Cairo',sans-serif" },
  /* .chat-input-bar */
  bar: {
    display: 'flex', gap: '.6rem', alignItems: 'center',
    padding: '.75rem 1rem',
    borderTop: '1px solid rgba(122,158,107,.1)',
    background: 'rgba(26,32,16,.6)',
    flexShrink: 0,
  },
  /* icon buttons */
  iconBtn: {
    width: 36, height: 36, borderRadius: '50%',
    background: 'rgba(122,158,107,.1)',
    border: '1px solid rgba(122,158,107,.2)',
    color: '#7A9E6B', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, transition: 'all .2s',
  },
  recActive: {
    background: 'rgba(196,118,58,.2)',
    borderColor: 'rgba(196,118,58,.5)',
    animation: 'sz-pulse-rec 1.2s ease-in-out infinite',
  },
  inputWrap: { flex: 1, position: 'relative' },
  /* .chat-input */
  input: {
    width: '100%', height: 38,
    background: 'rgba(255,255,255,.06)',
    border: '1px solid rgba(122,158,107,.2)',
    borderRadius: 50,
    padding: '0 1rem',
    fontSize: '.88rem',
    fontFamily: "'Cairo','DM Sans',sans-serif",
    color: 'rgba(245,240,232,.9)',
    direction: 'rtl', outline: 'none',
    transition: 'border-color .2s',
  },
  recOverlay: {
    position: 'absolute', inset: 0,
    display: 'flex', alignItems: 'center', gap: 6,
    paddingRight: '1rem', paddingLeft: '1rem',
    color: '#C4763A', fontSize: '.82rem', fontWeight: 600,
    pointerEvents: 'none',
    fontFamily: "'Cairo',sans-serif",
  },
  recDot: {
    width: 7, height: 7, borderRadius: '50%',
    background: '#C4763A',
    animation: 'sz-pulse-rec 1s ease infinite', flexShrink: 0,
  },
  /* .chat-send */
  sendBtn: {
    width: 34, height: 34, borderRadius: '50%',
    border: 'none', background: '#7A9E6B',
    color: '#FDFAF4', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0, transition: 'background .2s',
  },
  sendDisabled: { background: 'rgba(122,158,107,.2)', cursor: 'default' },
  modal: {
    position: 'fixed', inset: 0,
    background: 'rgba(10,16,6,.97)',
    zIndex: 200, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    gap: '1rem', padding: '1rem',
  },
  video: {
    width: '100%', maxWidth: 480, borderRadius: 16, background: '#000',
    border: '1px solid rgba(122,158,107,.2)',
  },
  modalBtns: { display: 'flex', gap: 10 },
  modalBtn: {
    padding: '.65rem 1.4rem',
    background: '#7A9E6B', color: '#FDFAF4',
    border: 'none', borderRadius: 50,
    fontSize: '.9rem', fontWeight: 600,
    fontFamily: "'Cairo',sans-serif", cursor: 'pointer',
  },
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=DM+Sans:opsz,wght@9..40,400;9..40,500&family=Cairo:wght@400;600;700&display=swap');
* { box-sizing: border-box; }
body { margin: 0; background: #1A2010; }

::-webkit-scrollbar { width: 3px; }
::-webkit-scrollbar-thumb { background: rgba(122,158,107,.3); border-radius: 2px; }

input::placeholder { color: rgba(245,240,232,.3) !important; }
input:focus { border-color: rgba(122,158,107,.5) !important; }

/* mirror landing .msg classes */
.sz-msg { max-width: 82%; }
.sz-msg-bot  { align-self: flex-start; }
.sz-msg-user { align-self: flex-end; }

@keyframes sz-msg-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes sz-pulse-dot {
  0%,100% { opacity: 1; transform: scale(1); }
  50%     { opacity: .5; transform: scale(.7); }
}
@keyframes sz-pulse-rec {
  0%,100% { box-shadow: 0 0 0 0 rgba(196,118,58,.5); }
  50%     { box-shadow: 0 0 0 7px rgba(196,118,58,0); }
}
@keyframes sz-spin { to { transform: rotate(360deg); } }
@keyframes sz-typing-dot {
  0%,60%,100% { transform: translateY(0); opacity: .4; }
  30%         { transform: translateY(-5px); opacity: 1; }
}

.sz-spin {
  display: inline-block;
  width: 14px; height: 14px;
  border: 2px solid rgba(122,158,107,.3);
  border-top-color: #7A9E6B;
  border-radius: 50%;
  animation: sz-spin .7s linear infinite;
}
.sz-typing {
  display: inline-flex; gap: 4px; align-items: center;
  padding: 4px 2px;
}
.sz-typing span {
  width: 6px; height: 6px; border-radius: 50%;
  background: #7A9E6B;
  animation: sz-typing-dot .8s ease-in-out infinite;
  display: inline-block;
}
.sz-typing span:nth-child(2) { animation-delay: .15s; }
.sz-typing span:nth-child(3) { animation-delay: .3s; }
`
