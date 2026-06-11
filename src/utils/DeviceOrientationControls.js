import * as THREE from 'three'

// Adapted from Three.js examples for gyroscope-based camera control
export class DeviceOrientationControls {
  constructor(camera) {
    this.camera = camera
    this.enabled = true
    this.deviceOrientation = {}
    this.screenOrientation = 0
    this.alphaOffset = 0

    this._onDeviceOrientationChange = this.onDeviceOrientationChange.bind(this)
    this._onScreenOrientationChange = this.onScreenOrientationChange.bind(this)

    window.addEventListener('orientationchange', this._onScreenOrientationChange)
    window.addEventListener('deviceorientation', this._onDeviceOrientationChange)

    this.screenOrientation = window.orientation || 0
  }

  onDeviceOrientationChange(event) {
    this.deviceOrientation = event
  }

  onScreenOrientationChange() {
    this.screenOrientation = window.orientation || 0
  }

  update() {
    if (!this.enabled) return

    const alpha = this.deviceOrientation.alpha
      ? THREE.MathUtils.degToRad(this.deviceOrientation.alpha) + this.alphaOffset
      : 0
    const beta = this.deviceOrientation.beta
      ? THREE.MathUtils.degToRad(this.deviceOrientation.beta)
      : 0
    const gamma = this.deviceOrientation.gamma
      ? THREE.MathUtils.degToRad(this.deviceOrientation.gamma)
      : 0
    const orient = THREE.MathUtils.degToRad(this.screenOrientation)

    const quaternion = new THREE.Quaternion()
    const zee = new THREE.Vector3(0, 0, 1)
    const euler = new THREE.Euler()
    const q0 = new THREE.Quaternion()
    const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5))

    euler.set(beta, alpha, -gamma, 'YXZ')
    quaternion.setFromEuler(euler)
    quaternion.multiply(q1)
    quaternion.multiply(q0.setFromAxisAngle(zee, -orient))

    this.camera.quaternion.copy(quaternion)
  }

  dispose() {
    window.removeEventListener('orientationchange', this._onScreenOrientationChange)
    window.removeEventListener('deviceorientation', this._onDeviceOrientationChange)
  }
}
