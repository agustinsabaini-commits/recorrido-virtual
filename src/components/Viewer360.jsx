import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { DeviceOrientationControls } from '../utils/DeviceOrientationControls'

export default function Viewer360({ imageUrl, vrMode }) {
  // 'idle' = no imageUrl yet | 'loading' = fetching | 'ready' = scene running | 'error' = load failed
  const [status, setStatus] = useState(imageUrl ? 'loading' : 'idle')
  const [errorUrl, setErrorUrl] = useState('')
  const mountRef = useRef(null)

  useEffect(() => {
    if (!mountRef.current) return

    if (!imageUrl) {
      setStatus('idle')
      return
    }

    setStatus('loading')

    const container = mountRef.current
    let disposed = false
    let cleanupScene = () => {}

    function initScene(img) {
      if (disposed) return
      setStatus('ready')

      // ── Three.js setup ──────────────────────────────────────────────
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(
        75,
        container.clientWidth / container.clientHeight,
        0.1,
        1000
      )
      camera.position.set(0, 0, 0.001)

      const renderer = new THREE.WebGLRenderer({ antialias: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.setSize(container.clientWidth, container.clientHeight)
      container.appendChild(renderer.domElement)

      // Sphere with inverted normals — renders texture from inside
      const geometry = new THREE.SphereGeometry(500, 60, 40)
      geometry.scale(-1, 1, 1)

      const texture = new THREE.Texture(img)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.needsUpdate = true

      const material = new THREE.MeshBasicMaterial({ map: texture })
      scene.add(new THREE.Mesh(geometry, material))

      // ── Controls ────────────────────────────────────────────────────
      let isDragging = false
      let prevMouse = { x: 0, y: 0 }
      let lon = 180 // start looking at center of texture (u=0.5), not the seam
      let lat = 0
      let lastInteraction = Date.now()
      let deviceControls = null
      let animId

      const isMobile = /Mobi|Android/i.test(navigator.userAgent)
      if (!vrMode && isMobile && window.DeviceOrientationEvent) {
        try { deviceControls = new DeviceOrientationControls(camera) } catch (_) {}
      }

      const onDown = (e) => {
        isDragging = true
        lastInteraction = Date.now()
        const p = e.touches ? e.touches[0] : e
        prevMouse = { x: p.clientX, y: p.clientY }
      }
      const onMove = (e) => {
        if (!isDragging) return
        lastInteraction = Date.now()
        const p = e.touches ? e.touches[0] : e
        lon -= (p.clientX - prevMouse.x) * 0.2
        lat = Math.max(-85, Math.min(85, lat + (p.clientY - prevMouse.y) * 0.1))
        prevMouse = { x: p.clientX, y: p.clientY }
      }
      const onUp = () => {
        isDragging = false
        lastInteraction = Date.now()
      }
      const onWheel = (e) => {
        lastInteraction = Date.now()
        camera.fov = Math.max(30, Math.min(100, camera.fov + e.deltaY * 0.05))
        camera.updateProjectionMatrix()
      }
      const onResize = () => renderer.setSize(container.clientWidth, container.clientHeight)

      container.addEventListener('mousedown', onDown)
      container.addEventListener('mousemove', onMove)
      container.addEventListener('mouseup', onUp)
      container.addEventListener('mouseleave', onUp)
      container.addEventListener('touchstart', onDown, { passive: true })
      container.addEventListener('touchmove', onMove, { passive: true })
      container.addEventListener('touchend', onUp)
      container.addEventListener('wheel', onWheel, { passive: true })
      window.addEventListener('resize', onResize)

      // ── Animation loop ───────────────────────────────────────────────
      function animate() {
        animId = requestAnimationFrame(animate)

        if (deviceControls && !isDragging) {
          deviceControls.update()
        } else {
          // Auto-pan slowly when idle (makes the tour feel alive)
          const idle = !isDragging && !deviceControls && (Date.now() - lastInteraction) > 2500
          if (idle) lon += 0.025

          const phi = THREE.MathUtils.degToRad(90 - lat)
          const theta = THREE.MathUtils.degToRad(lon)
          camera.lookAt(
            Math.sin(phi) * Math.cos(theta),
            Math.cos(phi),
            Math.sin(phi) * Math.sin(theta)
          )
        }

        const w = container.clientWidth
        const h = container.clientHeight

        if (vrMode) {
          const hw = Math.floor(w / 2)
          renderer.setScissorTest(true)
          renderer.setViewport(0, 0, hw, h)
          renderer.setScissor(0, 0, hw, h)
          camera.aspect = hw / h
          camera.updateProjectionMatrix()
          renderer.render(scene, camera)
          renderer.setViewport(hw, 0, hw, h)
          renderer.setScissor(hw, 0, hw, h)
          camera.aspect = hw / h
          camera.updateProjectionMatrix()
          renderer.render(scene, camera)
          renderer.setScissorTest(false)
        } else {
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.render(scene, camera)
        }
      }

      animate()

      cleanupScene = () => {
        cancelAnimationFrame(animId)
        window.removeEventListener('resize', onResize)
        container.removeEventListener('mousedown', onDown)
        container.removeEventListener('mousemove', onMove)
        container.removeEventListener('mouseup', onUp)
        container.removeEventListener('mouseleave', onUp)
        container.removeEventListener('touchstart', onDown)
        container.removeEventListener('touchmove', onMove)
        container.removeEventListener('touchend', onUp)
        container.removeEventListener('wheel', onWheel)
        if (deviceControls) deviceControls.dispose()
        geometry.dispose()
        material.dispose()
        texture.dispose()
        renderer.dispose()
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement)
        }
      }
    }

    // HEIC/HEIF (iPhone format) can't be decoded by WebGL.
    // Cloudinary converts format on-the-fly when you change the URL extension,
    // so .heic → .jpg requests the JPEG version from their CDN.
    const resolvedUrl = imageUrl.replace(/\.(heic|heif)(\?|#|$)/i, '.jpg$2')

    let blobUrl = null
    const controller = new AbortController()

    // Two-stage loading with fallback:
    // Stage 1 — fetch() → blob URL (avoids CORS cache poisoning, cleanest for WebGL).
    // Stage 2 — new Image() + crossOrigin (fallback if fetch is blocked by extension/CORS).
    ;(async () => {
      // ── Stage 1: fetch ──────────────────────────────────────────────────────
      try {
        const res = await fetch(resolvedUrl, { signal: controller.signal, credentials: 'omit' })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const blob = await res.blob()
        if (disposed) return
        blobUrl = URL.createObjectURL(blob)
        const img = new Image()
        img.onload = () => { if (!disposed) initScene(img) }
        img.onerror = () => {
          console.warn('Viewer360: blob img.onerror — trying direct crossOrigin')
          if (!disposed) loadViaImg()
        }
        img.src = blobUrl
        return
      } catch (e) {
        if (e.name === 'AbortError') return
        console.warn('Viewer360: fetch failed (' + e.message + ') — trying crossOrigin img')
      }

      // ── Stage 2: new Image() + crossOrigin ──────────────────────────────────
      if (!disposed) loadViaImg()

      function loadViaImg() {
        if (disposed) return
        const img = new Image()
        img.crossOrigin = 'anonymous'
        const cbUrl = resolvedUrl.includes('?')
          ? `${resolvedUrl}&_=${Date.now()}`
          : `${resolvedUrl}?_=${Date.now()}`
        img.onload = () => { if (!disposed) initScene(img) }
        img.onerror = () => {
          if (!disposed) {
            console.error('Viewer360: both methods failed. original:', imageUrl, 'resolved:', resolvedUrl)
            setErrorUrl(resolvedUrl)
            setStatus('error')
          }
        }
        img.src = cbUrl
      }
    })()

    return () => {
      disposed = true
      controller.abort()
      cleanupScene()
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [imageUrl, vrMode])

  return (
    <div
      ref={mountRef}
      style={{
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        cursor: 'grab',
        background: '#000',
        touchAction: 'none',
        position: 'relative',
      }}
    >
      {status === 'loading' && (
        <div style={loadingOverlayStyle}>
          <div style={spinnerStyle} />
        </div>
      )}
      {status === 'error' && (
        <div style={errorOverlayStyle}>
          <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 14, textAlign: 'center', padding: '0 32px', marginBottom: 16 }}>
            No se pudo cargar la imagen.
          </p>
          {errorUrl ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '0 24px', width: '100%', maxWidth: 480 }}>
              <p style={{ color: 'rgba(255,255,255,0.2)', fontSize: 10, textAlign: 'center', wordBreak: 'break-all', userSelect: 'text' }}>
                {errorUrl}
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  href={errorUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.12)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    color: 'rgba(255,255,255,0.7)',
                    fontSize: 12,
                    textDecoration: 'none',
                    cursor: 'pointer',
                  }}
                >
                  Abrir URL
                </a>
                <CopyBtn url={errorUrl} />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

function CopyBtn({ url }) {
  const [copied, setCopied] = useState(false)
  function copy() {
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {
      // fallback: select the text manually
      prompt('Copiá esta URL:', url)
    })
  }
  return (
    <button
      onClick={copy}
      style={{
        padding: '7px 14px',
        borderRadius: 8,
        background: copied ? 'rgba(76,175,130,0.2)' : 'rgba(200,169,110,0.15)',
        border: `1px solid ${copied ? 'rgba(76,175,130,0.5)' : 'rgba(200,169,110,0.4)'}`,
        color: copied ? '#4CAF82' : '#C8A96E',
        fontSize: 12,
        cursor: 'pointer',
      }}
    >
      {copied ? '✓ Copiado' : 'Copiar URL'}
    </button>
  )
}

const loadingOverlayStyle = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
}

const errorOverlayStyle = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'auto',   // allow clicks on links/buttons inside
}

const spinnerStyle = {
  width: 36,
  height: 36,
  border: '2px solid rgba(255,255,255,0.08)',
  borderTop: '2px solid #C8A96E',
  borderRadius: '50%',
  animation: 'spin360 0.8s linear infinite',
}
