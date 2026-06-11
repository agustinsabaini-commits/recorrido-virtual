import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { collection, query, where, getDocs, doc, updateDoc, increment } from 'firebase/firestore'
import { db } from '../firebase/config'
import Viewer360 from '../components/Viewer360'

function thumbUrl(url, w = 160, h = 110) {
  if (!url) return url
  const jpg = url.replace(/\.(heic|heif)(\?|#|$)/i, '.jpg$2')
  return jpg.replace('/upload/', `/upload/w_${w},h_${h},c_fill,f_auto,q_auto/`)
}

export default function Tour() {
  const { propertyId } = useParams()
  const navigate = useNavigate()
  const [property, setProperty] = useState(null)
  const [currentRoom, setCurrentRoom] = useState(0)
  const [vrMode, setVrMode] = useState(false)
  const [shared, setShared] = useState(false)
  const [loadError, setLoadError] = useState(false)

  // Walkthrough transition state
  const [fading, setFading] = useState(false)
  const [roomLabel, setRoomLabel] = useState('')
  const transitioning = useRef(false)

  useEffect(() => {
    loadProperty()
  }, [propertyId])

  async function loadProperty() {
    try {
      const q = query(collection(db, 'properties'), where('propertyId', '==', propertyId))
      const snap = await getDocs(q)
      if (!snap.empty) {
        const d = snap.docs[0]
        setProperty({ id: d.id, ...d.data() })
        // Count client views — fire and forget
        updateDoc(doc(db, 'properties', d.id), { views: increment(1) }).catch(() => {})
      } else {
        setLoadError(true)
      }
    } catch (e) {
      console.error('Error cargando tour:', e)
      setLoadError(true)
    }
  }

  // Smooth room transition — fade to black → swap room → fade in
  function changeRoom(newIndex) {
    if (transitioning.current || newIndex === currentRoom) return
    if (!rooms[newIndex]) return

    transitioning.current = true
    setFading(true)
    setRoomLabel(rooms[newIndex])

    setTimeout(() => {
      setCurrentRoom(newIndex)
      setTimeout(() => {
        setFading(false)
        setTimeout(() => {
          transitioning.current = false
          setRoomLabel('')
        }, 350)
      }, 60)
    }, 300)
  }

  function toggleVR() {
    if (!vrMode && screen.orientation?.lock) {
      screen.orientation.lock('landscape').catch(() => {})
    } else if (vrMode && screen.orientation?.unlock) {
      screen.orientation.unlock()
    }
    setVrMode(v => !v)
  }

  function shareWhatsApp() {
    const link = `${window.location.origin}/tour/${propertyId}`
    const text = `Recorrido virtual 360° de ${property?.name}${property?.address ? ' — ' + property.address : ''}: ${link}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  function shareLink() {
    const link = `${window.location.origin}/tour/${propertyId}`
    if (navigator.share) {
      navigator.share({ title: property?.name, url: link })
    } else {
      navigator.clipboard.writeText(link)
      setShared(true)
      setTimeout(() => setShared(false), 2000)
    }
  }

  if (loadError) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', flexDirection: 'column', gap: 16 }}>
      <p style={{ color: 'var(--text-muted)' }}>No se pudo cargar el tour.</p>
      <button style={styles.btnPrimary} onClick={() => navigate('/')}>Volver al inicio</button>
    </div>
  )

  if (!property) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
      <div style={styles.loadingDot} />
    </div>
  )

  const rooms = property.rooms?.filter(r => property.photos?.[r]) || []
  const currentPhoto = property.photos?.[rooms[currentRoom]]

  if (rooms.length === 0) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', flexDirection: 'column', gap: 16 }}>
      <p style={{ color: 'var(--text-muted)' }}>Esta propiedad no tiene fotos todavia.</p>
      <button style={styles.btnPrimary} onClick={() => navigate(`/captura/${propertyId}`)}>
        Agregar fotos
      </button>
    </div>
  )

  const hasPrev = currentRoom > 0
  const hasNext = currentRoom < rooms.length - 1

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#000' }}>

      {/* VISOR 360 */}
      <Viewer360
        imageUrl={currentPhoto}
        vrMode={vrMode}
        key={currentPhoto}
      />

      {/* TRANSITION OVERLAY — fade to black between rooms */}
      <div style={{
        position: 'absolute',
        inset: 0,
        zIndex: 25,
        background: '#000',
        pointerEvents: 'none',
        opacity: fading ? 1 : 0,
        transition: 'opacity 0.3s ease',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        {roomLabel ? (
          <div style={styles.roomLabelWrap}>
            <p style={styles.roomLabelSmall}>Entrando a</p>
            <p style={styles.roomLabelBig}>{roomLabel}</p>
          </div>
        ) : null}
      </div>

      {/* HEADER */}
      {!vrMode && (
        <div style={styles.headerOverlay}>
          <button style={styles.iconBtn} onClick={() => navigate('/')}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>
          <div style={styles.propertyInfo}>
            <p style={styles.propertyName}>{property.name}</p>
            <p style={styles.propertyAddr}>
              {rooms.length} ambiente{rooms.length !== 1 ? 's' : ''}
              {property.address ? ` · ${property.address}` : ''}
            </p>
          </div>
          <button style={styles.iconBtn} onClick={shareLink}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={shared ? '#4CAF82' : 'currentColor'} strokeWidth="2">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
          </button>
        </div>
      )}

      {/* NAV ARROWS — walk to prev/next room */}
      {!vrMode && rooms.length > 1 && (
        <>
          {hasPrev && (
            <button
              style={{ ...styles.navArrow, left: 20 }}
              onClick={() => changeRoom(currentRoom - 1)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M15 18l-6-6 6-6"/>
              </svg>
              <span style={styles.navLabel}>{rooms[currentRoom - 1]}</span>
            </button>
          )}
          {hasNext && (
            <button
              style={{ ...styles.navArrow, right: 20 }}
              onClick={() => changeRoom(currentRoom + 1)}
            >
              <span style={styles.navLabel}>{rooms[currentRoom + 1]}</span>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M9 18l6-6-6-6"/>
              </svg>
            </button>
          )}
        </>
      )}

      {/* FOOTER */}
      {!vrMode && (
        <div style={styles.footerOverlay}>
          {/* Room thumbnail strip */}
          <div style={styles.thumbStrip}>
            {rooms.map((r, i) => (
              <div key={r} style={styles.thumbItem} onClick={() => changeRoom(i)}>
                <div style={{
                  ...styles.thumbFrame,
                  ...(i === currentRoom ? styles.thumbFrameActive : {})
                }}>
                  <img
                    src={thumbUrl(property.photos?.[r])}
                    alt={r}
                    style={styles.thumbImg}
                    draggable={false}
                  />
                  {i === currentRoom && <div style={styles.thumbActiveDot} />}
                </div>
                <p style={{
                  ...styles.thumbLabel,
                  ...(i === currentRoom ? styles.thumbLabelActive : {})
                }}>{r}</p>
              </div>
            ))}
          </div>

          {/* Bottom actions */}
          <div style={styles.footerActions}>
            <button style={styles.actionBtn} onClick={shareWhatsApp}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              <span>Compartir</span>
            </button>

            <button style={styles.vrBtn} onClick={toggleVR}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M2 8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8z"/>
                <circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/>
              </svg>
              <span>Modo VR</span>
            </button>
          </div>
        </div>
      )}

      {/* VR bar */}
      {vrMode && (
        <div style={styles.vrBar}>
          <button style={styles.vrExitBtn} onClick={toggleVR}>
            Salir del modo VR
          </button>
          <p style={styles.vrHint}>Coloca el celular en los lentes Cardboard</p>
        </div>
      )}

    </div>
  )
}

const styles = {
  loadingDot: {
    width: 32,
    height: 32,
    border: '2px solid rgba(255,255,255,0.08)',
    borderTop: '2px solid #C8A96E',
    borderRadius: '50%',
    animation: 'spin360 0.8s linear infinite',
  },
  roomLabelWrap: {
    textAlign: 'center',
  },
  roomLabelSmall: {
    fontSize: 11,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: 'rgba(200,169,110,0.6)',
    marginBottom: 6,
    fontFamily: 'var(--font-body)',
  },
  roomLabelBig: {
    fontFamily: 'var(--font-display)',
    fontSize: 28,
    fontWeight: 700,
    color: '#C8A96E',
    letterSpacing: '-0.02em',
  },
  headerOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '16px 20px',
    background: 'linear-gradient(to bottom, rgba(0,0,0,0.75) 0%, transparent 100%)',
    zIndex: 10,
  },
  iconBtn: {
    width: 40, height: 40,
    borderRadius: '50%',
    background: 'rgba(255,255,255,0.12)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
    flexShrink: 0,
    border: '1px solid rgba(255,255,255,0.15)',
  },
  propertyInfo: { flex: 1 },
  propertyName: {
    fontFamily: 'var(--font-display)',
    fontSize: 16,
    fontWeight: 600,
    color: '#fff',
  },
  propertyAddr: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.55)',
    marginTop: 2,
  },
  navArrow: {
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '12px 16px',
    borderRadius: 28,
    background: 'rgba(0,0,0,0.55)',
    backdropFilter: 'blur(12px)',
    color: '#fff',
    zIndex: 10,
    border: '1px solid rgba(255,255,255,0.18)',
    cursor: 'pointer',
    transition: 'background 0.2s',
    maxWidth: 140,
  },
  navLabel: {
    fontSize: 12,
    fontWeight: 500,
    color: 'rgba(255,255,255,0.75)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: 80,
  },
  footerOverlay: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    padding: '16px 20px 28px',
    background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)',
    zIndex: 10,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 14,
  },
  thumbStrip: {
    display: 'flex',
    gap: 8,
    overflowX: 'auto',
    maxWidth: '100%',
    paddingBottom: 2,
    msOverflowStyle: 'none',
    scrollbarWidth: 'none',
  },
  thumbItem: {
    flex: '0 0 auto',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 5,
    cursor: 'pointer',
  },
  thumbFrame: {
    width: 72,
    height: 50,
    borderRadius: 7,
    overflow: 'hidden',
    border: '2px solid rgba(255,255,255,0.15)',
    transition: 'border-color 0.2s',
    position: 'relative',
    flexShrink: 0,
  },
  thumbFrameActive: {
    border: '2px solid var(--accent)',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  thumbActiveDot: {
    position: 'absolute',
    bottom: 4,
    left: '50%',
    transform: 'translateX(-50%)',
    width: 6,
    height: 6,
    borderRadius: '50%',
    background: 'var(--accent)',
  },
  thumbLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: 72,
  },
  thumbLabelActive: {
    color: 'var(--accent)',
    fontWeight: 600,
  },
  footerActions: {
    display: 'flex',
    gap: 10,
    alignItems: 'center',
  },
  actionBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    padding: '9px 18px',
    borderRadius: 24,
    background: 'rgba(37,211,102,0.15)',
    color: '#25D366',
    fontSize: 13,
    fontWeight: 600,
    border: '1px solid rgba(37,211,102,0.35)',
    backdropFilter: 'blur(8px)',
    cursor: 'pointer',
  },
  vrBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    padding: '9px 18px',
    borderRadius: 24,
    background: 'rgba(200,169,110,0.15)',
    color: 'var(--accent)',
    fontSize: 13,
    fontWeight: 600,
    border: '1px solid rgba(200,169,110,0.35)',
    backdropFilter: 'blur(8px)',
    cursor: 'pointer',
  },
  vrBar: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '16px 20px 28px',
    background: 'rgba(0,0,0,0.5)',
    zIndex: 10,
    gap: 8,
  },
  vrExitBtn: {
    padding: '10px 24px',
    borderRadius: 24,
    background: 'rgba(255,255,255,0.15)',
    color: '#fff',
    fontSize: 14,
    border: '1px solid rgba(255,255,255,0.3)',
  },
  vrHint: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.45)',
  },
  btnPrimary: {
    background: 'var(--accent)',
    color: '#0A0A0A',
    fontWeight: 600,
    fontSize: 14,
    padding: '14px 28px',
    borderRadius: 8,
    fontFamily: 'var(--font-display)',
  },
}
