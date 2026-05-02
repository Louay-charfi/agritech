const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export async function classifyImage(imageBlob) {
  const form = new FormData()
  form.append('image', imageBlob, 'leaf.jpg')
  const res = await fetch(`${BASE_URL}/classify`, { method: 'POST', body: form })
  if (!res.ok) throw new Error(`Classification échouée (${res.status})`)
  return res.json()
}

export async function transcribeAudio(audioBlob) {
  const ext  = audioBlob.type.includes('ogg') ? '.ogg' : audioBlob.type.includes('mp4') ? '.mp4' : '.webm'
  const form = new FormData()
  form.append('audio', audioBlob, `recording${ext}`)
  const res = await fetch(`${BASE_URL}/transcribe`, { method: 'POST', body: form })
  if (!res.ok) throw new Error(`Transcription échouée (${res.status})`)
  return res.json()
}

export async function askQuestion(question, disease = '', confidence = 0) {
  const res = await fetch(`${BASE_URL}/ask`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ question, disease, confidence }),
  })
  if (!res.ok) throw new Error(`Requête échouée (${res.status})`)
  return res.json()
}
