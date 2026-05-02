import { useRef, useState, useCallback } from 'react'

const styles = {
  wrap:      { display:'flex', flexDirection:'column', gap:'0.75rem' },
  preview:   { width:'100%', borderRadius:'12px', overflow:'hidden', background:'#000', lineHeight:0 },
  img:       { width:'100%', maxHeight:'280px', objectFit:'contain', display:'block' },
  video:     { width:'100%', maxHeight:'280px', objectFit:'cover',   display:'block' },
  btnRow:    { display:'flex', gap:'0.6rem', flexWrap:'wrap' },
  btnGreen:  { flex:1, padding:'0.7rem', background:'#2d6a4f', color:'#fff', border:'none', borderRadius:'10px', fontSize:'1rem', fontWeight:700, cursor:'pointer', fontFamily:'Cairo,sans-serif', minHeight:'48px' },
  btnGray:   { flex:1, padding:'0.7rem', background:'#f0f4f0', color:'#2d6a4f', border:'1.5px solid #74c69d', borderRadius:'10px', fontSize:'0.9rem', fontWeight:600, cursor:'pointer', fontFamily:'Cairo,sans-serif', minHeight:'48px' },
  hint:      { fontSize:'0.8rem', color:'#6b7280', textAlign:'center' },
}

export default function CameraCapture({ onCapture }) {
  const videoRef    = useRef(null)
  const streamRef   = useRef(null)
  const fileRef     = useRef(null)
  const [mode, setMode]       = useState('idle')   // idle | camera | preview
  const [imgUrl, setImgUrl]   = useState(null)

  const openCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      setMode('camera')
      setTimeout(() => { if (videoRef.current) videoRef.current.srcObject = stream }, 100)
    } catch {
      fileRef.current?.click()
    }
  }

  const capture = useCallback(() => {
    const video  = videoRef.current
    const canvas = document.createElement('canvas')
    canvas.width  = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    canvas.toBlob(blob => {
      const url = URL.createObjectURL(blob)
      setImgUrl(url)
      setMode('preview')
      onCapture(blob, url)
      streamRef.current?.getTracks().forEach(t => t.stop())
    }, 'image/jpeg', 0.92)
  }, [onCapture])

  const reset = () => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    setMode('idle')
    setImgUrl(null)
    onCapture(null, null)
  }

  const onFileChange = e => {
    const file = e.target.files[0]
    if (!file) return
    const url = URL.createObjectURL(file)
    setImgUrl(url)
    setMode('preview')
    onCapture(file, url)
  }

  return (
    <div style={styles.wrap}>
      {mode === 'idle' && (
        <>
          <div style={styles.btnRow}>
            <button style={styles.btnGreen} onClick={openCamera}>📷 التقاط صورة</button>
            <button style={styles.btnGray}  onClick={() => fileRef.current?.click()}>📁 اختر من الجهاز</button>
          </div>
          <p style={styles.hint}>التقط صورة ورقة الزيتون أو اختر من المكتبة</p>
        </>
      )}

      {mode === 'camera' && (
        <>
          <div style={styles.preview}>
            <video ref={videoRef} autoPlay playsInline muted style={styles.video} />
          </div>
          <div style={styles.btnRow}>
            <button style={styles.btnGreen} onClick={capture}>📸 التقاط</button>
            <button style={styles.btnGray}  onClick={reset}>✕ إلغاء</button>
          </div>
        </>
      )}

      {mode === 'preview' && imgUrl && (
        <>
          <div style={styles.preview}>
            <img src={imgUrl} alt="الورقة" style={styles.img} />
          </div>
          <button style={styles.btnGray} onClick={reset}>🔄 إعادة التصوير</button>
        </>
      )}

      <input ref={fileRef} type="file" accept="image/*" style={{ display:'none' }} onChange={onFileChange} />
    </div>
  )
}
