import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  collection, query, where, getDocs, doc, updateDoc, deleteField
} from 'firebase/firestore'
import { db } from '../firebase/config'

const CLOUDINARY_CLOUD_NAME = 'dljt491zy'
const CLOUDINARY_UPLOAD_PRESET = 'tour-inmobiliario'

// Convert HEIC/HEIF to .jpg in URL — Cloudinary serves JPEG when extension changes
const toJpgUrl = url => url?.replace(/\.(heic|heif)(\?|#|$)/i, '.jpg$2') ?? url

// Compress JPEG/PNG to max 3072px. HEIC/HEIF skipped — Cloudinary handles on delivery.
function compressImage(file) {
  if (/\.(heic|heif)$/i.test(file.name)) return Promise.resolve(file)
  return new Promise((resolve) => {
    let done = false
    const finish = r => { if (!done) { done = true; resolve(r) } }
    const timer = setTimeout(() => finish(file), 6000)
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      try {
        const MAX = 3072
        const scale = Math.min(1, MAX / Math.max(img.width || 1, img.height || 1))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale) || 1
        canvas.height = Math.round(img.height * scale) || 1
        const ctx = canvas.getContext('2d')
        if (!ctx) { clearTimeout(timer); finish(file); return }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        canvas.toBlob(blob => {
          clearTimeout(timer)
          finish(blob ? new File([blob], file.name, { type: 'image/jpeg' }) : file)
        }, 'image/jpeg', 0.88)
      } catch { clearTimeout(timer); finish(file) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); clearTimeout(timer); finish(file) }
    img.src = url
  })
}

export default function Capture() {
  const { propertyId } = useParams()
  const navigate = useNavigate()
  const [property, setProperty] = useState(null)
  const [docId, setDocId] = useState(null)
  const [photos, setPhotos] = useState({})
  const [loadError, setLoadError] = useState(false)

  // Editing state — which room is being edited right now
  const [editingRoom, setEditingRoom] = useState(null)   // room name string
  const [selectedFile, setSelectedFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [isHeic, setIsHeic] = useState(false)

  // Upload state
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState(null)
  const [batchStatus, setBatchStatus] = useState('')

  const fileRef = useRef()
  const editorRef = useRef()

  useEffect(() => { loadProperty() }, [propertyId])

  async function loadProperty() {
    try {
      const q = query(collection(db, 'properties'), where('propertyId', '==', propertyId))
      const snap = await getDocs(q)
      if (!snap.empty) {
        const d = snap.docs[0]
        setProperty({ id: d.id, ...d.data() })
        setDocId(d.id)
        setPhotos(d.data().photos || {})
      } else {
        setLoadError(true)
      }
    } catch (e) {
      console.error('Error cargando propiedad:', e)
      setLoadError(true)
    }
  }

  function openRoomEditor(roomName) {
    if (uploading) return
    setEditingRoom(roomName)
    setSelectedFile(null)
    setPreview(null)
    setIsHeic(false)
    setUploadError(null)
    // Scroll editor into view after render
    setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80)
  }

  function closeEditor() {
    setEditingRoom(null)
    setSelectedFile(null)
    setPreview(null)
    setIsHeic(false)
    setUploadError(null)
  }

  function handleFileSelect(e) {
    const files = Array.from(e.target.files)
    if (!files.length) return
    setUploadError(null)
    setTimeout(() => { if (fileRef.current) fileRef.current.value = '' }, 300)

    if (files.length === 1) {
      const f = files[0]
      setSelectedFile(f)
      setIsHeic(/\.(heic|heif)$/i.test(f.name))
      setPreview(URL.createObjectURL(f))
    } else {
      // Batch: start uploading multiple photos to consecutive rooms
      const rooms = property.rooms
      const startIdx = rooms.indexOf(editingRoom)
      setUploading(true)
      setBatchStatus(`Preparando ${files.length} fotos...`)
      uploadBatch(files, startIdx >= 0 ? startIdx : 0)
    }
  }

  async function uploadToCloudinary(file, roomName, signal) {
    const compressed = await compressImage(file)
    const formData = new FormData()
    formData.append('file', compressed)
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET)
    formData.append('folder', `tours/${propertyId}`)
    formData.append('public_id', roomName.replace(/\s+/g, '_'))

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: 'POST', body: formData, signal }
    )
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    if (!data.secure_url) throw new Error(data.error?.message || 'Sin URL')
    return toJpgUrl(data.secure_url)
  }

  // Upload single file to editingRoom
  async function uploadPhoto() {
    if (!selectedFile || !editingRoom || !docId) return
    setUploading(true)
    setUploadProgress(20)
    setUploadError(null)

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 90_000)
    try {
      const url = await uploadToCloudinary(selectedFile, editingRoom, controller.signal)
      setUploadProgress(85)
      const newPhotos = { ...photos, [editingRoom]: url }
      await updateDoc(doc(db, 'properties', docId), { photos: newPhotos })
      setPhotos(newPhotos)
      setUploadProgress(100)
      setTimeout(() => {
        setUploading(false)
        setUploadProgress(0)
        closeEditor()
      }, 500)
    } catch (e) {
      setUploading(false)
      setUploadProgress(0)
      setUploadError(e.name === 'AbortError'
        ? 'Tardó demasiado. Intentá con mejor señal.'
        : 'No se pudo guardar. Verificá tu conexión e intentá de nuevo.')
    } finally {
      clearTimeout(timeout)
    }
  }

  // Upload multiple files starting from startIdx room
  async function uploadBatch(files, startIdx) {
    const rooms = property.rooms
    const targets = []
    for (let i = 0; i < files.length && startIdx + i < rooms.length; i++) {
      targets.push({ name: rooms[startIdx + i], file: files[i] })
    }
    if (!targets.length) {
      setUploading(false); setBatchStatus('')
      setUploadError('No quedan ambientes disponibles.')
      return
    }

    setUploadError(null)
    let newPhotos = { ...photos }
    const failed = []

    for (let i = 0; i < targets.length; i++) {
      const { name, file } = targets[i]
      setBatchStatus(`${name} · ${i + 1} de ${targets.length}`)
      setUploadProgress(Math.round((i / targets.length) * 88))

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 90_000)
      try {
        const url = await uploadToCloudinary(file, name, controller.signal)
        newPhotos = { ...newPhotos, [name]: url }
        await updateDoc(doc(db, 'properties', docId), { photos: newPhotos })
        setPhotos({ ...newPhotos })
      } catch (e) {
        console.error(`Error subiendo "${name}":`, e)
        failed.push(name)
      } finally {
        clearTimeout(timeout)
      }
    }

    setUploadProgress(100)
    setBatchStatus(failed.length ? `Listo (${failed.length} fallo${failed.length > 1 ? 'n' : ''})` : '¡Listo!')
    setTimeout(() => {
      setUploading(false)
      setUploadProgress(0)
      setBatchStatus('')
      closeEditor()
      if (failed.length) {
        setUploadError(`No se pudieron subir: ${failed.join(', ')}. Seleccionalas de nuevo.`)
      }
    }, 700)
  }

  async function deleteRoomPhoto(roomName) {
    if (uploading) return
    try {
      await updateDoc(doc(db, 'properties', docId), {
        [`photos.${roomName}`]: deleteField()
      })
      const updated = { ...photos }
      delete updated[roomName]
      setPhotos(updated)
      if (editingRoom === roomName) closeEditor()
    } catch (e) {
      console.error('Error eliminando foto:', e)
    }
  }

  if (loadError) return (
    <div style={S.centered}>
      <p style={{ color: 'var(--text-muted)' }}>No se encontró la propiedad.</p>
      <button style={S.btnSecondary} onClick={() => navigate('/')}>Volver al inicio</button>
    </div>
  )
  if (!property) return (
    <div style={S.centered}>
      <p style={{ color: 'var(--text-muted)' }}>Cargando...</p>
    </div>
  )

  const rooms = property.rooms || []
  const done = Object.keys(photos).length
  const total = rooms.length
  const pct = total > 0 ? Math.round((done / total) * 100) : 0

  return (
    <div style={S.page}>
      {/* Header */}
      <header style={S.header}>
        <button style={S.back} onClick={() => navigate('/')}>← Volver</button>
        <div style={S.progressBar}>
          <div style={{ ...S.progressFill, width: `${pct}%` }} />
        </div>
        <span style={S.counter}>{done}/{total}</span>
      </header>

      <div style={S.body}>
        <p style={S.eyebrow}>Fotos de la propiedad</p>
        <h1 style={S.title}>{property.name}</h1>
        {property.address && <p style={S.address}>{property.address}</p>}

        {/* Batch upload overlay */}
        {uploading && batchStatus && (
          <div style={S.batchBanner}>
            <p style={S.batchLabel}>Subiendo fotos</p>
            <p style={S.batchRoom}>{batchStatus}</p>
            <div style={S.uploadBarWrap}>
              <div style={{ ...S.uploadFill, width: `${uploadProgress}%` }} />
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 6 }}>{uploadProgress}%</p>
          </div>
        )}

        {uploadError && (
          <p style={S.errorMsg}>{uploadError}</p>
        )}

        {/* Room grid */}
        <div style={S.grid}>
          {rooms.map(room => {
            const hasPhoto = !!photos[room]
            const isEditing = editingRoom === room
            return (
              <div
                key={room}
                style={{
                  ...S.tile,
                  ...(isEditing ? S.tileEditing : {}),
                  ...(hasPhoto ? S.tileDone : S.tileEmpty),
                }}
                onClick={() => openRoomEditor(room)}
              >
                {hasPhoto ? (
                  <>
                    <img
                      src={toJpgUrl(photos[room])}
                      alt={room}
                      style={S.tileImg}
                      draggable={false}
                    />
                    <div style={S.tileOverlay}>
                      <button
                        style={S.deletePhotoBtn}
                        onClick={e => { e.stopPropagation(); deleteRoomPhoto(room) }}
                        title={`Eliminar foto de ${room}`}
                      >
                        ✕
                      </button>
                    </div>
                    <div style={S.tileLabel}>
                      <span style={S.tileLabelCheck}>✓</span> {room}
                    </div>
                  </>
                ) : (
                  <div style={S.tileEmptyInner}>
                    <div style={S.tilePlusIcon}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                        <circle cx="12" cy="13" r="4"/>
                      </svg>
                    </div>
                    <p style={S.tileRoomName}>{room}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Room editor — shown below grid when a room is selected */}
        {editingRoom && !uploading && (
          <div ref={editorRef} style={S.editor}>
            <div style={S.editorHeader}>
              <p style={S.editorTitle}>
                {photos[editingRoom] ? `Reemplazar foto · ${editingRoom}` : `Agregar foto · ${editingRoom}`}
              </p>
              <button style={S.closeBtn} onClick={closeEditor}>✕</button>
            </div>

            {/* Tips */}
            <div style={S.tips}>
              {['Parate en el centro del ambiente',
                'Capturá incluyendo techo y piso',
                'Podés seleccionar varias fotos a la vez'
              ].map((t, i) => (
                <p key={i} style={S.tip}><span style={S.tipNum}>{i + 1}</span>{t}</p>
              ))}
            </div>

            {/* File picker trigger */}
            {!preview ? (
              <button
                style={S.pickBtn}
                onClick={() => fileRef.current?.click()}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                  <circle cx="12" cy="13" r="4"/>
                </svg>
                Fotografiar o elegir de galería
              </button>
            ) : (
              /* Preview */
              <div style={S.previewWrap}>
                {isHeic ? (
                  <div style={S.heicPlaceholder}>
                    <span style={{ fontSize: 36 }}>📷</span>
                    <p style={{ marginTop: 10, fontWeight: 500 }}>Foto seleccionada</p>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      {selectedFile?.name}
                    </p>
                  </div>
                ) : (
                  <img src={preview} alt="preview" style={S.previewImg} />
                )}
                {uploading && (
                  <div style={S.uploadOverlay}>
                    <div style={S.uploadBarWrap}>
                      <div style={{ ...S.uploadFill, width: `${uploadProgress}%` }} />
                    </div>
                    <p style={{ color: '#fff', fontSize: 13, marginTop: 8 }}>Subiendo... {uploadProgress}%</p>
                  </div>
                )}
              </div>
            )}

            {uploadError && <p style={S.errorMsg}>{uploadError}</p>}

            {preview && !uploading && (
              <div style={S.editorActions}>
                <button style={S.btnSecondary} onClick={() => { setPreview(null); setSelectedFile(null); setIsHeic(false) }}>
                  Cambiar foto
                </button>
                <button style={S.btnPrimary} onClick={uploadPhoto}>
                  Subir foto
                </button>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileSelect}
            />
          </div>
        )}

        {done > 0 && !uploading && (
          <button style={S.viewTourBtn} onClick={() => navigate(`/tour/${propertyId}`)}>
            Ver tour · {done} de {total} ambiente{total !== 1 ? 's' : ''}
          </button>
        )}
      </div>
    </div>
  )
}

const S = {
  page: { minHeight: '100vh', background: 'var(--bg)' },
  centered: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', height: '100vh', gap: 16,
  },
  header: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '14px 20px', borderBottom: '1px solid var(--border)',
    position: 'sticky', top: 0, background: 'var(--bg)', zIndex: 10,
  },
  back: {
    background: 'transparent', color: 'var(--text-muted)',
    fontSize: 13, padding: '6px 0', whiteSpace: 'nowrap',
  },
  progressBar: { flex: 1, height: 3, background: 'var(--surface2)', borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: '100%', background: 'var(--accent)', borderRadius: 2, transition: 'width 0.3s ease' },
  counter: { fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' },
  body: { padding: '24px 20px', maxWidth: 560, margin: '0 auto' },
  eyebrow: {
    fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase',
    color: 'var(--accent)', marginBottom: 6,
  },
  title: {
    fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700,
    letterSpacing: '-0.02em', marginBottom: 4,
  },
  address: { fontSize: 13, color: 'var(--text-muted)', marginBottom: 24 },

  batchBanner: {
    background: 'var(--surface)', border: '1px solid var(--border)',
    borderRadius: 'var(--radius)', padding: '20px 24px',
    textAlign: 'center', marginBottom: 20,
  },
  batchLabel: {
    fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase',
    color: 'var(--text-muted)', marginBottom: 6,
  },
  batchRoom: {
    fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600,
    color: 'var(--text)', marginBottom: 12,
  },
  errorMsg: {
    color: 'var(--danger)', fontSize: 13, textAlign: 'center',
    marginBottom: 16, lineHeight: 1.5,
  },

  // Room grid
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
    gap: 12,
    marginBottom: 20,
  },
  tile: {
    position: 'relative', borderRadius: 'var(--radius)',
    overflow: 'hidden', cursor: 'pointer',
    aspectRatio: '4/3',
    transition: 'transform 0.15s, box-shadow 0.15s',
  },
  tileEditing: {
    boxShadow: '0 0 0 2px var(--accent)',
  },
  tileDone: { background: 'var(--surface2)' },
  tileEmpty: {
    background: 'var(--surface)',
    border: '1.5px dashed var(--border)',
  },
  tileImg: {
    width: '100%', height: '100%', objectFit: 'cover', display: 'block',
  },
  tileOverlay: {
    position: 'absolute', top: 6, right: 6,
  },
  deletePhotoBtn: {
    background: 'rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.2)',
    color: '#fff', borderRadius: 6, width: 26, height: 26,
    fontSize: 11, cursor: 'pointer', display: 'flex',
    alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)',
  },
  tileLabel: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    background: 'linear-gradient(transparent, rgba(0,0,0,0.7))',
    color: '#fff', fontSize: 11, fontWeight: 600,
    padding: '12px 8px 6px', letterSpacing: '0.02em',
  },
  tileLabelCheck: { color: '#4CAF82', marginRight: 3 },
  tileEmptyInner: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', height: '100%', gap: 8,
    color: 'var(--text-muted)',
  },
  tilePlusIcon: { opacity: 0.5 },
  tileRoomName: { fontSize: 12, fontWeight: 500, textAlign: 'center', padding: '0 8px' },

  // Room editor panel
  editor: {
    background: 'var(--surface)', border: '1px solid var(--border)',
    borderRadius: 'var(--radius)', padding: '20px',
    marginBottom: 20,
  },
  editorHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 16,
  },
  editorTitle: {
    fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 600, color: 'var(--accent)',
  },
  closeBtn: {
    background: 'transparent', color: 'var(--text-muted)', fontSize: 16,
    border: 'none', cursor: 'pointer', padding: '0 4px', lineHeight: 1,
  },
  tips: { display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 },
  tip: { display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, color: 'var(--text-muted)' },
  tipNum: {
    width: 20, height: 20, borderRadius: '50%', background: 'var(--accent-dim)',
    color: 'var(--accent)', fontSize: 11, fontWeight: 600, display: 'inline-flex',
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  pickBtn: {
    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
    gap: 10, padding: '14px', border: '1.5px dashed var(--border)',
    borderRadius: 'var(--radius-sm)', background: 'transparent',
    color: 'var(--text)', fontSize: 14, cursor: 'pointer',
    transition: 'border-color 0.2s',
  },
  previewWrap: { position: 'relative', borderRadius: 'var(--radius-sm)', overflow: 'hidden', marginBottom: 12 },
  previewImg: { width: '100%', display: 'block', maxHeight: 260, objectFit: 'cover' },
  heicPlaceholder: {
    background: 'var(--surface2)', borderRadius: 'var(--radius-sm)',
    padding: '32px 24px', textAlign: 'center', color: 'var(--text)',
    marginBottom: 12,
  },
  uploadOverlay: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    background: 'rgba(0,0,0,0.8)', padding: '14px 20px', textAlign: 'center',
  },
  uploadBarWrap: { width: '100%', height: 4, background: 'var(--surface2)', borderRadius: 2, overflow: 'hidden' },
  uploadFill: { height: '100%', background: 'var(--accent)', borderRadius: 2, transition: 'width 0.3s ease' },
  editorActions: { display: 'flex', gap: 10 },
  btnPrimary: {
    flex: 1, background: 'var(--accent)', color: '#0A0A0A',
    fontWeight: 600, fontSize: 14, padding: '12px 20px',
    borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-display)',
    cursor: 'pointer', border: 'none',
  },
  btnSecondary: {
    flex: 1, background: 'transparent', color: 'var(--text-muted)',
    fontSize: 14, padding: '12px 20px', borderRadius: 'var(--radius-sm)',
    border: '1px solid var(--border)', cursor: 'pointer',
  },
  viewTourBtn: {
    width: '100%', background: 'var(--accent)', color: '#0A0A0A',
    fontWeight: 600, fontSize: 14, padding: '14px',
    borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-display)',
    cursor: 'pointer', border: 'none', marginTop: 4,
  },
}
