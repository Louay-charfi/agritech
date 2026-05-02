const styles = {
  wrap:       { display:'flex', flexDirection:'column', gap:'0.9rem' },
  diseaseCard:{ borderRadius:'12px', padding:'0.85rem 1rem', display:'flex', alignItems:'center', gap:'0.75rem' },
  diseaseIcon:{ fontSize:'2rem', lineHeight:1 },
  diseaseName:{ flex:1 },
  diseaseFr:  { fontSize:'0.78rem', opacity:0.75, marginTop:'2px' },
  confBadge:  { fontSize:'0.82rem', fontWeight:700, padding:'3px 10px', borderRadius:'99px', background:'rgba(0,0,0,0.12)' },
  answer:     { fontSize:'1.05rem', lineHeight:1.9, padding:'0.85rem 1rem', borderRadius:'12px', background:'#fff', borderRight:'4px solid #40916c', direction:'rtl', textAlign:'right' },
  answerWarn: { borderRightColor:'#f59e0b', background:'#fffbeb' },
  sourceRow:  { fontSize:'0.78rem', color:'#6b7280', display:'flex', alignItems:'center', gap:'0.4rem' },
  sourceBadge:{ background:'#d8f3dc', color:'#1b4332', padding:'2px 8px', borderRadius:'4px', fontWeight:700 },
  refusedBox: { background:'#fffbeb', border:'1.5px solid #f59e0b', borderRadius:'12px', padding:'0.85rem 1rem', display:'flex', gap:'0.6rem', alignItems:'flex-start' },
}

function confidenceColor(conf) {
  if (conf >= 0.8) return { background:'#fee2e2', color:'#991b1b' }  // disease confirmed
  if (conf >= 0.55) return { background:'#fff3cd', color:'#856404' } // uncertain
  return { background:'#d8f3dc', color:'#1b4332' }                   // healthy / low
}

export default function DiagnosisResult({ disease, answer, source, refused }) {
  return (
    <div style={styles.wrap}>

      {/* Disease card */}
      {disease && disease.disease_key !== 'sain' ? (
        <div style={{ ...styles.diseaseCard, ...confidenceColor(disease.confidence) }}>
          <span style={styles.diseaseIcon}>🌿</span>
          <div style={styles.diseaseName}>
            <div style={{ fontWeight:700, fontSize:'1rem' }}>{disease.disease_ar}</div>
            <div style={styles.diseaseFr}>{disease.disease_fr}</div>
          </div>
          <span style={styles.confBadge}>{Math.round(disease.confidence * 100)}%</span>
        </div>
      ) : disease ? (
        <div style={{ ...styles.diseaseCard, background:'#d8f3dc', color:'#1b4332' }}>
          <span style={styles.diseaseIcon}>✅</span>
          <div style={styles.diseaseName}>
            <div style={{ fontWeight:700 }}>الورقة سليمة</div>
            <div style={styles.diseaseFr}>Sain — {Math.round(disease.confidence * 100)}%</div>
          </div>
        </div>
      ) : null}

      {/* Answer */}
      {refused ? (
        <div style={styles.refusedBox}>
          <span style={{ fontSize:'1.4rem' }}>⚠️</span>
          <p style={{ fontSize:'0.95rem', lineHeight:1.8, direction:'rtl', textAlign:'right' }}>{answer}</p>
        </div>
      ) : (
        <div style={{ ...styles.answer, ...(refused ? styles.answerWarn : {}) }}>
          {answer}
        </div>
      )}

      {/* Source */}
      {source && (
        <div style={styles.sourceRow}>
          <span>📚 المصدر:</span>
          <span style={styles.sourceBadge}>{source}</span>
        </div>
      )}
    </div>
  )
}
