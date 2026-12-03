import {IMAGE_MATERIAL_ASSET} from "UIKit.lspkg/Scripts/Utility/Assets"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

// Theme accent (shared doctrine). Additive display: alpha fades toward transparent.
const CYAN = new vec4(0.4, 0.93, 1.0, 1.0)

const ARROW_NAME = "OffscreenArrow"
const ARROW_ICON_PATH = "../Icons/arrow_forward.png"

const DEFAULT_ARROW_SIZE_CM = 4
const DEFAULT_EDGE_FACTOR = 0.38
const DEFAULT_DISTANCE_CM = 70
const MIN_DISTANCE_CM = 1

// Design-guide half-FOV used only when no Camera can be resolved.
const FALLBACK_HALF_FOV_H_DEG = 13.5
const FALLBACK_HALF_FOV_V_DEG = 18.3

const FADE_SECONDS = 0.15
const DEG_TO_RAD = Math.PI / 180
const LOG_PREFIX = "[GhostRollArrowUI]"

/**
 * Head-locked off-screen pointer. Passive view: it renders the direction pushed via
 * setArrow() and holds no domain state. The root (GhostRollArrowRoot) is a child of the
 * camera, so its local XY plane is the view plane; the arrow glyph points +X at rotation 0.
 */
@component
export class GhostRollArrowUI extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("Camera used to size the view plane. Falls back to the first Camera up the parent chain.")
  camera: Camera

  @input
  @hint("Arrow icon edge length in cm.")
  arrowSizeCm: number = DEFAULT_ARROW_SIZE_CM

  @input
  @hint("Fraction of the view half-extent where the arrow sits (0..1).")
  edgeFactor: number = DEFAULT_EDGE_FACTOR

  // Logical state (what was last pushed). Never read back from visuals.
  private requestedVisible = false
  private requestedAngleDeg = 0

  // Build products.
  private built = false
  private rootTransform: Transform | null = null
  private arrowObject: SceneObject | null = null
  private arrowTransform: Transform | null = null
  private arrowImage: Image | null = null
  private iconLoaded = false
  private iconWarningPrinted = false

  // Camera resolution (input first, then one parent-chain walk).
  private resolvedCamera: Camera | null = null
  private cameraSearched = false

  // Fade: a single UpdateEvent, enabled only while a fade is running.
  private fadeEvent: UpdateEvent | null = null
  private currentAlpha = 0
  private targetAlpha = 0

  onAwake(): void {
    try {
      this.build()
    } catch (e) {
      print(`${LOG_PREFIX} build failed: ${e}`)
    }
  }

  /**
   * Show or hide the off-screen arrow and point it toward the target.
   * screenAngleDeg is the view-plane direction: 0 = right, 90 = up (counter-clockwise).
   * Safe to call every frame and before onAwake.
   */
  public setArrow(visible: boolean, screenAngleDeg: number): void {
    const nextVisible = !!visible
    if (typeof screenAngleDeg === "number" && isFinite(screenAngleDeg)) {
      this.requestedAngleDeg = screenAngleDeg
    }
    const visibilityChanged = nextVisible !== this.requestedVisible
    this.requestedVisible = nextVisible

    if (!this.built) {
      return
    }
    try {
      this.placeArrow()
      if (visibilityChanged) {
        this.applyVisibility(false)
      }
    } catch (e) {
      print(`${LOG_PREFIX} setArrow failed: ${e}`)
    }
  }

  /** The logical visible flag last set via setArrow (false by default). */
  public isArrowVisible(): boolean {
    return this.requestedVisible
  }

  // ---------------------------------------------------------------- build

  private build(): void {
    const root = this.getSceneObject()
    this.rootTransform = root.getTransform()

    this.fadeEvent = this.createEvent("UpdateEvent")
    this.fadeEvent.bind(() => this.onFadeUpdate())
    this.fadeEvent.enabled = false

    const arrowObject = this.findDirectChild(root, ARROW_NAME) ?? createChildSceneObjectWithParentLayer(ARROW_NAME, root)
    this.arrowObject = arrowObject
    this.arrowTransform = arrowObject.getTransform()
    // Hidden until a visible state is applied below.
    arrowObject.enabled = false

    let image = arrowObject.getComponent("Component.Image")
    if (!image || isNull(image)) {
      image = arrowObject.createComponent("Component.Image")
    }
    if (!image || isNull(image)) {
      print(`${LOG_PREFIX} could not create the arrow Image; arrow stays hidden`)
      return
    }
    this.arrowImage = image

    const material = IMAGE_MATERIAL_ASSET && !isNull(IMAGE_MATERIAL_ASSET) ? IMAGE_MATERIAL_ASSET.clone() : null
    if (!material || isNull(material)) {
      print(`${LOG_PREFIX} UIKit image material unavailable; arrow stays hidden`)
      return
    }
    image.mainMaterial = material
    image.stretchMode = StretchMode.Stretch
    image.horizontalAlignment = HorizontalAlignment.Center
    image.verticalAlignment = VerticalAlignment.Center
    image.mainPass.depthTest = true
    image.mainPass.depthWrite = false

    const texture = this.loadArrowTexture()
    if (texture) {
      image.mainPass.baseTex = texture
      this.iconLoaded = true
    } else {
      this.warnIconMissingOnce()
    }

    const size = this.getArrowSize()
    this.arrowTransform.setLocalScale(new vec3(size, size, 1))
    this.arrowTransform.setLocalPosition(vec3.zero())
    this.arrowTransform.setLocalRotation(quat.quatIdentity())

    this.currentAlpha = 0
    this.targetAlpha = 0
    this.setAlpha(0)

    this.resolveCamera()

    this.built = true
    // Apply whatever state was pushed before the build.
    this.placeArrow()
    this.applyVisibility(true)

    print(`${LOG_PREFIX} built`)
  }

  private loadArrowTexture(): Texture | null {
    try {
      // String literal (not ARROW_ICON_PATH): Lens Studio packages requireAsset targets by static literal scan.
      const tex = requireAsset("../Icons/arrow_forward.png") as Texture
      return tex && !isNull(tex) ? tex : null
    } catch (e) {
      return null
    }
  }

  private findDirectChild(parent: SceneObject, name: string): SceneObject | null {
    const count = parent.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = parent.getChild(i)
      if (child && !isNull(child) && child.name === name) {
        return child
      }
    }
    return null
  }

  private warnIconMissingOnce(): void {
    if (this.iconWarningPrinted) {
      return
    }
    this.iconWarningPrinted = true
    print(`${LOG_PREFIX} arrow icon ${ARROW_ICON_PATH} failed to load; arrow stays hidden`)
  }

  // ---------------------------------------------------------------- camera

  private resolveCamera(): void {
    if (this.cameraSearched) {
      return
    }
    this.cameraSearched = true
    let node: SceneObject | null = this.getSceneObject()
    while (node && !isNull(node)) {
      const cam = node.getComponent("Component.Camera")
      if (cam && !isNull(cam)) {
        this.resolvedCamera = cam
        return
      }
      node = node.getParent()
    }
    if (!this.hasInputCamera()) {
      print(`${LOG_PREFIX} no Camera found; using design-guide FOV`)
    }
  }

  private hasInputCamera(): boolean {
    return !!this.camera && !isNull(this.camera)
  }

  private getActiveCamera(): Camera | null {
    if (this.hasInputCamera()) {
      return this.camera
    }
    if (this.resolvedCamera && !isNull(this.resolvedCamera)) {
      return this.resolvedCamera
    }
    return null
  }

  // ---------------------------------------------------------------- placement

  private getArrowSize(): number {
    const v = this.arrowSizeCm
    return typeof v === "number" && isFinite(v) && v > 0 ? v : DEFAULT_ARROW_SIZE_CM
  }

  private getEdgeFactor(): number {
    const v = this.edgeFactor
    return typeof v === "number" && isFinite(v) && v > 0 ? v : DEFAULT_EDGE_FACTOR
  }

  private getViewDistance(): number {
    if (!this.rootTransform) {
      return DEFAULT_DISTANCE_CM
    }
    const d = Math.abs(this.rootTransform.getLocalPosition().z)
    return isFinite(d) && d >= MIN_DISTANCE_CM ? d : DEFAULT_DISTANCE_CM
  }

  private placeArrow(): void {
    if (!this.arrowTransform) {
      return
    }
    const d = this.getViewDistance()

    let halfW = d * Math.tan(FALLBACK_HALF_FOV_H_DEG * DEG_TO_RAD)
    let halfH = d * Math.tan(FALLBACK_HALF_FOV_V_DEG * DEG_TO_RAD)
    const cam = this.getActiveCamera()
    if (cam) {
      // camera.fov is the vertical FOV in radians; read fresh each placement.
      const fov = cam.fov
      const aspect = cam.aspect
      if (isFinite(fov) && fov > 0 && fov < Math.PI && isFinite(aspect) && aspect > 0) {
        halfH = d * Math.tan(fov / 2)
        halfW = halfH * aspect
      }
    }

    const edge = this.getEdgeFactor()
    const a = this.requestedAngleDeg * DEG_TO_RAD
    this.arrowTransform.setLocalPosition(new vec3(Math.cos(a) * edge * halfW, Math.sin(a) * edge * halfH, 0))
    // Runtime rotation is radians; the glyph points +X, so rotate about view-plane Z.
    this.arrowTransform.setLocalRotation(quat.fromEulerAngles(0, 0, a))
  }

  // ---------------------------------------------------------------- visibility

  private applyVisibility(immediate: boolean): void {
    if (!this.arrowObject || isNull(this.arrowObject)) {
      return
    }
    if (!this.iconLoaded || !this.arrowImage) {
      this.arrowObject.enabled = false
      if (this.fadeEvent) {
        this.fadeEvent.enabled = false
      }
      if (this.requestedVisible) {
        this.warnIconMissingOnce()
      }
      return
    }

    this.targetAlpha = this.requestedVisible ? 1 : 0

    if (immediate || !this.fadeEvent) {
      this.currentAlpha = this.targetAlpha
      this.setAlpha(this.currentAlpha)
      this.arrowObject.enabled = this.requestedVisible
      if (this.fadeEvent) {
        this.fadeEvent.enabled = false
      }
      return
    }

    if (this.requestedVisible && !this.arrowObject.enabled) {
      this.arrowObject.enabled = true
    }
    if (this.currentAlpha !== this.targetAlpha) {
      this.fadeEvent.enabled = true
    } else {
      this.fadeEvent.enabled = false
      this.arrowObject.enabled = this.requestedVisible
    }
  }

  private onFadeUpdate(): void {
    const dt = getDeltaTime()
    const step = FADE_SECONDS > 0 ? Math.max(0, dt) / FADE_SECONDS : 1
    if (this.currentAlpha < this.targetAlpha) {
      this.currentAlpha = Math.min(this.targetAlpha, this.currentAlpha + step)
    } else {
      this.currentAlpha = Math.max(this.targetAlpha, this.currentAlpha - step)
    }
    this.setAlpha(this.currentAlpha)

    if (this.currentAlpha === this.targetAlpha) {
      if (this.fadeEvent) {
        this.fadeEvent.enabled = false
      }
      if (this.targetAlpha === 0 && this.arrowObject && !isNull(this.arrowObject)) {
        this.arrowObject.enabled = false
      }
    }
  }

  private setAlpha(alpha: number): void {
    if (!this.arrowImage || isNull(this.arrowImage)) {
      return
    }
    this.arrowImage.mainPass.baseColor = new vec4(CYAN.r, CYAN.g, CYAN.b, CYAN.a * alpha)
  }
}
