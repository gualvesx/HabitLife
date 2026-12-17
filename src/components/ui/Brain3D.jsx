import { useEffect, useRef } from 'react'
import * as THREE from 'three'

const MODEL_URL = '/amethyst_cortex.glb'

async function loadValidGLB(loader, url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  if (buf.byteLength < 12) throw new Error('GLB too small')

  const magic = new Uint8Array(buf, 0, 4)
  if (!(magic[0] === 0x67 && magic[1] === 0x6c && magic[2] === 0x54 && magic[3] === 0x46)) {
    throw new Error('Not a valid GLB')
  }

  return new Promise((resolve, reject) => loader.parse(buf, '', resolve, reject))
}

export function Brain3D({ className, style }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let disposed = false
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    } catch (err) {
      console.error('Brain3D WebGL init failed:', err.message)
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15

    const scene = new THREE.Scene()
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || 460
    const h = canvas.clientHeight || canvas.parentElement?.clientHeight || 460
    renderer.setSize(w, h, false)

    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100)
    camera.position.set(0, 0.15, 4.2)
    camera.lookAt(0, 0, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 0.75))
    const key  = new THREE.DirectionalLight(0xddd6fe, 3.5); key.position.set(5, 8, 5);    scene.add(key)
    const back = new THREE.DirectionalLight(0x4c1d95, 2.2); back.position.set(-5, -3, -4); scene.add(back)
    const rim  = new THREE.PointLight(0xa78bfa, 4, 12);     rim.position.set(2, 4, -3);   scene.add(rim)
    const fill = new THREE.PointLight(0x7c3aed, 2.5, 10);   fill.position.set(-4, 1, 3);  scene.add(fill)

    const pivot = new THREE.Group()
    scene.add(pivot)

    let animId = null
    let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0

    const updatePointer = (clientX, clientY) => {
      const r = canvas.getBoundingClientRect()
      if (!r.width || !r.height) return
      mouseX = ((clientX - r.left) / r.width - 0.5) * 1.8
      mouseY = -((clientY - r.top) / r.height - 0.5) * 1.2
    }
    const onMouse = e => updatePointer(e.clientX, e.clientY)
    const onTouch = e => {
      if (e.touches?.[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY)
    }
    window.addEventListener('mousemove', onMouse, { passive: true })
    window.addEventListener('touchmove', onTouch, { passive: true })

    ;(async () => {
      try {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
        const loader = new GLTFLoader()

        const gltf = await loadValidGLB(loader, MODEL_URL)
        if (disposed) return

        const model = gltf.scene
        model.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(model)
        const cen = box.getCenter(new THREE.Vector3())
        const sz  = box.getSize(new THREE.Vector3()).length()
        const scale = sz > 0 ? 3.2 / sz : 1

        // Scale first, then shift by scaled center so model sits at pivot origin (0,0,0)
        model.scale.setScalar(scale)
        model.position.set(-cen.x * scale, -cen.y * scale, -cen.z * scale)

        model.traverse(obj => {
          if (obj.isMesh && obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
            mats.forEach(m => {
              m.roughness = Math.max(0.08, (m.roughness ?? 0.5) * 0.55)
              m.metalness = Math.min(0.92, (m.metalness ?? 0.1) + 0.35)
              m.needsUpdate = true
            })
          }
        })

        pivot.add(model)
      } catch (err) {
        console.error('Brain3D GLB failed:', err.message)
      }
    })()

    let t = 0
    const render = () => {
      animId = requestAnimationFrame(render)
      t += 0.005
      targetX += (mouseX - targetX) * 0.035
      targetY += (mouseY - targetY) * 0.035
      rim.intensity = 3.5 + Math.sin(t * 1.8) * 0.8

      pivot.rotation.y = t * 0.28 + targetX * 0.45
      pivot.rotation.x = Math.sin(t * 0.22) * 0.08 + targetY * 0.18
      pivot.position.y = Math.sin(t * 0.6) * 0.06

      renderer.render(scene, camera)
    }
    render()

    const handleResize = () => {
      const el = canvas.parentElement || canvas
      const nw = el.clientWidth, nh = el.clientHeight
      if (!nw || !nh) return
      renderer.setSize(nw, nh, false)
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(handleResize)
    ro.observe(canvas.parentElement || canvas)
    handleResize()

    return () => {
      disposed = true
      cancelAnimationFrame(animId)
      window.removeEventListener('mousemove', onMouse)
      window.removeEventListener('touchmove', onTouch)
      ro.disconnect()
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: '100%', height: '100%', display: 'block', ...style }}
    />
  )
}
