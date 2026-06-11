import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, addDoc, getDocs, query, orderBy, serverTimestamp, deleteDoc, doc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { v4 as uuidv4 } from 'uuid'

const ROOM_LABELS = ['Living', 'Cocina', 'Dormitorio principal', 'Dormitorio 2', 'Baño', 'Patio', 'Garage', 'Comedor', 'Estudio', 'Terraza']

function thumbUrl(url) {
  if (!url) return null
  const jpg = url.replace(/\.(heic|heif)(\?|#|$)/i, '.jpg$2')
  return jpg.replace('/upload/', '/upload/w_320,h_180,c_fill,f_auto,q_auto/')
}

export default function Home() {
  const navigate = useNavigate()
  const [properties, setProperties] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', address: '', rooms: [] })
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)  // { id, name }

  useEffect(() => {
    loadProperties()
  }, [])

  async function loadProperties() {
    try {
      const q = query(collection(db, 'properties'), orderBy('createdAt', 'desc'))
      const snap = await getDocs(q)
      setProperties(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    } catch (e) {
      console.error(e)
    }
  }

  function toggleRoom(room) {
    setForm(f => ({
      ...f,
      rooms: f.rooms.includes(room)
        ? f.rooms.filter(r => r !== room)
        : [...f.rooms, room]
    }))
  }

  async function createProperty() {
    if (!form.name.trim() || form.rooms.length === 0) return
    setLoading(true)
    try {
      const id = uuidv4().slice(0, 8)
      const doc = await addDoc(collection(db, 'properties'), {
        propertyId: id,
        name: form.name,
        address: form.address,
        rooms: form.rooms,
        photos: {},
        createdAt: serverTimestamp()
      })
      setShowForm(false)
      setForm({ name: '', address: '', rooms: [] })
      await loadProperties()
      navigate(`/captura/${id}`)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  function copyLink(propertyId) {
    const link = `${window.location.origin}/tour/${propertyId}`
    navigator.clipboard.writeText(link)
    setCopied(propertyId)
    setTimeout(() => setCopied(null), 2000)
  }

  async function deleteProperty(docId) {
    try {
      await deleteDoc(doc(db, 'properties', docId))
      setProperties(prev => prev.filter(p => p.id !== docId))
      setConfirmDelete(null)
    } catch (e) {
      console.error('Error eliminando propiedad:', e)
    }
  }

  function shareWhatsApp(property) {
    const link = `${window.location.origin}/tour/${property.propertyId}`
    const text = `Recorrido virtual 360 de ${property.name}${property.address ? ' - ' + property.address : ''}: ${link}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Panel del asesor</p>
          <h1 style={styles.title}>Tour 360</h1>
        </div>
        <button style={styles.btnPrimary} onClick={() => setShowForm(true)}>
          + Nueva propiedad
        </button>
      </header>

      {showForm && (
        <div style={styles.modal}>
          <div style={styles.modalBox}>
            <h2 style={styles.modalTitle}>Nueva propiedad</h2>

            <label style={styles.label}>Nombre de la propiedad</label>
            <input
              style={styles.input}
              placeholder="Ej: Departamento Flores 3 amb"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            />

            <label style={styles.label}>Direccion (opcional)</label>
            <input
              style={styles.input}
              placeholder="Ej: Av. Rivadavia 4500, CABA"
              value={form.address}
              onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
            />

            <label style={styles.label}>Ambientes a fotografiar</label>
            <div style={styles.roomGrid}>
              {ROOM_LABELS.map(room => (
                <button
                  key={room}
                  style={{
                    ...styles.roomBtn,
                    ...(form.rooms.includes(room) ? styles.roomBtnActive : {})
                  }}
                  onClick={() => toggleRoom(room)}
                >
                  {room}
                </button>
              ))}
            </div>

            <div style={styles.modalActions}>
              <button style={styles.btnSecondary} onClick={() => setShowForm(false)}>
                Cancelar
              </button>
              <button
                style={{
                  ...styles.btnPrimary,
                  opacity: (!form.name.trim() || form.rooms.length === 0) ? 0.4 : 1
                }}
                onClick={createProperty}
                disabled={loading || !form.name.trim() || form.rooms.length === 0}
              >
                {loading ? 'Creando...' : 'Crear y fotografiar'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={styles.list}>
        {properties.length === 0 && (
          <div style={styles.empty}>
            <p style={{ color: 'var(--text-muted)', fontSize: 15 }}>
              No hay propiedades todavia. Crea la primera.
            </p>
          </div>
        )}
        {properties.map(p => {
          const total = p.rooms?.length || 0
          const done = Object.keys(p.photos || {}).length
          const pct = total > 0 ? Math.round((done / total) * 100) : 0
          const photoColor = done === 0 ? 'var(--text-muted)' : pct === 100 ? 'var(--success)' : 'var(--accent)'
          const firstPhoto = p.rooms?.map(r => p.photos?.[r]).find(Boolean)
          const views = p.views || 0
          return (
            <div key={p.id} style={styles.card}>
              {firstPhoto && (
                <div style={styles.cardThumb}>
                  <img src={thumbUrl(firstPhoto)} alt="" style={styles.cardThumbImg} />
                  <div style={styles.cardThumbGradient} />
                  {views > 0 && (
                    <div style={styles.viewsBadge}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: 4 }}>
                        <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>
                      </svg>
                      {views} vista{views !== 1 ? 's' : ''}
                    </div>
                  )}
                </div>
              )}
              <div style={{ padding: '20px 24px' }}>
              <div style={styles.cardTop}>
                <div style={{ flex: 1 }}>
                  <h3 style={styles.cardTitle}>{p.name}</h3>
                  {p.address && <p style={styles.cardSub}>{p.address}</p>}
                  <p style={{ fontSize: 13, marginTop: 6, color: photoColor, fontWeight: 500 }}>
                    {done === 0
                      ? `Sin fotos · ${total} ambiente${total !== 1 ? 's' : ''}`
                      : pct === 100
                        ? `✓ ${done} foto${done !== 1 ? 's' : ''} · completo`
                        : `${done} de ${total} foto${total !== 1 ? 's' : ''} cargada${done !== 1 ? 's' : ''}`}
                  </p>
                  {!firstPhoto && views > 0 && (
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      {views} vista{views !== 1 ? 's' : ''}
                    </p>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ ...styles.badge, background: done === 0 ? 'var(--surface2)' : pct === 100 ? 'rgba(76,175,130,0.15)' : 'var(--accent-dim)', color: photoColor, borderColor: done === 0 ? 'var(--border)' : pct === 100 ? 'rgba(76,175,130,0.3)' : 'rgba(200,169,110,0.3)' }}>
                    {pct === 100 ? '✓ Completo' : `${done}/${total}`}
                  </div>
                  {confirmDelete?.id === p.id ? (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>¿Eliminar?</span>
                      <button
                        style={{ ...styles.btnOutline, color: 'var(--danger)', borderColor: 'var(--danger)', padding: '4px 10px', fontSize: 12 }}
                        onClick={() => deleteProperty(p.id)}
                      >
                        Sí
                      </button>
                      <button
                        style={{ ...styles.btnOutline, padding: '4px 10px', fontSize: 12 }}
                        onClick={() => setConfirmDelete(null)}
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      style={{ ...styles.btnOutline, padding: '5px 10px', color: 'var(--text-muted)', opacity: 0.6 }}
                      title="Eliminar propiedad"
                      onClick={() => setConfirmDelete({ id: p.id, name: p.name })}
                    >
                      🗑
                    </button>
                  )}
                </div>
              </div>

              <div style={styles.progressBar}>
                <div style={{ ...styles.progressFill, width: `${pct}%` }} />
              </div>

              <div style={styles.cardActions}>
                <button style={styles.btnOutline} onClick={() => navigate(`/captura/${p.propertyId}`)}>
                  {done === 0 ? 'Agregar fotos' : done < total ? 'Continuar fotos' : 'Editar fotos'}
                </button>
                {pct > 0 && (
                  <>
                    <button style={styles.btnOutline} onClick={() => navigate(`/tour/${p.propertyId}`)}>
                      Ver tour
                    </button>
                    <button
                      style={{ ...styles.btnOutline, color: '#25D366', borderColor: '#25D366' }}
                      onClick={() => shareWhatsApp(p)}
                    >
                      WhatsApp
                    </button>
                    <button style={styles.btnOutline} onClick={() => copyLink(p.propertyId)}>
                      {copied === p.propertyId ? 'Copiado ✓' : 'Copiar link'}
                    </button>
                  </>
                )}
              </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const styles = {
  page: {
    maxWidth: 720,
    margin: '0 auto',
    padding: '32px 20px',
    minHeight: '100vh',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 40,
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: 'var(--accent)',
    marginBottom: 4,
    fontFamily: 'var(--font-body)',
  },
  title: {
    fontFamily: 'var(--font-display)',
    fontSize: 36,
    fontWeight: 700,
    color: 'var(--text)',
    letterSpacing: '-0.02em',
  },
  btnPrimary: {
    background: 'var(--accent)',
    color: '#0A0A0A',
    fontWeight: 600,
    fontSize: 14,
    padding: '12px 20px',
    borderRadius: 'var(--radius-sm)',
    fontFamily: 'var(--font-display)',
    transition: 'opacity 0.15s',
  },
  btnSecondary: {
    background: 'transparent',
    color: 'var(--text-muted)',
    fontSize: 14,
    padding: '12px 20px',
    borderRadius: 'var(--radius-sm)',
    border: '1px solid var(--border)',
  },
  btnOutline: {
    background: 'transparent',
    color: 'var(--text-muted)',
    fontSize: 12,
    padding: '8px 14px',
    borderRadius: 'var(--radius-sm)',
    border: '1px solid var(--border)',
    transition: 'border-color 0.15s, color 0.15s',
  },
  modal: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.75)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    padding: 20,
  },
  modalBox: {
    background: 'var(--surface)',
    borderRadius: 'var(--radius)',
    padding: 28,
    width: '100%',
    maxWidth: 480,
    border: '1px solid var(--border)',
  },
  modalTitle: {
    fontFamily: 'var(--font-display)',
    fontSize: 22,
    fontWeight: 600,
    marginBottom: 24,
  },
  label: {
    display: 'block',
    fontSize: 12,
    color: 'var(--text-muted)',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    width: '100%',
    background: 'var(--surface2)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    padding: '12px 14px',
    color: 'var(--text)',
    fontSize: 14,
    outline: 'none',
  },
  roomGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  roomBtn: {
    background: 'var(--surface2)',
    border: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontSize: 13,
    padding: '8px 14px',
    borderRadius: 'var(--radius-sm)',
    transition: 'all 0.15s',
  },
  roomBtnActive: {
    background: 'var(--accent-dim)',
    borderColor: 'var(--accent)',
    color: 'var(--accent)',
  },
  modalActions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 28,
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  empty: {
    textAlign: 'center',
    padding: '60px 0',
  },
  card: {
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    overflow: 'hidden',
  },
  cardThumb: {
    position: 'relative',
    height: 140,
    overflow: 'hidden',
  },
  cardThumbImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  cardThumbGradient: {
    position: 'absolute',
    inset: 0,
    background: 'linear-gradient(transparent 40%, rgba(20,20,20,0.85))',
  },
  viewsBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    display: 'flex',
    alignItems: 'center',
    background: 'rgba(0,0,0,0.6)',
    backdropFilter: 'blur(8px)',
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11,
    fontWeight: 500,
    padding: '4px 8px',
    borderRadius: 20,
    border: '1px solid rgba(255,255,255,0.15)',
  },
  cardTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  cardTitle: {
    fontFamily: 'var(--font-display)',
    fontSize: 18,
    fontWeight: 600,
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 13,
    color: 'var(--text-muted)',
  },
  badge: {
    fontSize: 11,
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: 20,
    letterSpacing: '0.04em',
    whiteSpace: 'nowrap',
    border: '1px solid',
  },
  progressBar: {
    height: 3,
    background: 'var(--surface2)',
    borderRadius: 2,
    marginBottom: 16,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    background: 'var(--accent)',
    borderRadius: 2,
    transition: 'width 0.4s ease',
  },
  cardActions: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
  },
}
