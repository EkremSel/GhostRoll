/**
 * GhostRollStepCardUI.ts — passive step card on the scene-authored `StepCardRoot`.
 *
 * Owns: the card subtree (CardBody > CardBacking + CardContent > StepCardTitle/StepCardCue,
 * and StepCardDot > DotHalo + DotCore), and the collapse/expand morph between the full card
 * and a glowing cyan dot.
 * Must not: hold domain state, own step logic, or add any Interactable/collider/Frame/Button.
 * It renders what is pushed (setStep / setExpanded) and emits no events.
 * Size: one cohesive component (build, text push, morph tween and pulse share private visual state).
 *
 * Additive display (black = transparent, light adds light): the plate is dark and low-alpha with a
 * thin bright-cyan edge so the panel reads; the title is pure white and the cue very light cyan,
 * both at full opacity.
 *
 * UIKit 4.0.0 (InteractionKit 4.0.0), Lens Studio 5.25.1. Every import below was verified
 * against Cache/TypeScript/Src/Packages/UIKit.lspkg.
 */
import {ElementContent, TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexDirection, FlexJustify, FlexAlign} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"

// ─── Theme (additive display) ──────────────────────────────────────────
const TITLE_WHITE = new vec4(1.0, 1.0, 1.0, 1.0) // title: pure white
const CUE_LIGHT_CYAN = new vec4(0.88, 0.98, 1.0, 1.0) // cue: very light cyan, full opacity
const CYAN = new vec4(0.4, 0.93, 1.0, 1.0) // accent: dot core
const CYAN_HALO = new vec4(0.4, 0.93, 1.0, 0.28) // soft glow halo
const PLATE_FILL = new vec4(0.03, 0.08, 0.11, 0.4) // dark, low alpha: near-invisible on additive
const PLATE_EDGE = new vec4(0.35, 0.95, 1.0, 1.0) // thin bright-cyan edge so the panel reads
const PLATE_BORDER_SIZE = 0.15

// ─── Geometry (cm, local space of StepCardRoot, content faces +Z) ───────
const CARD_W = 30
const CARD_H = 15
const CARD_RADIUS = 1.6
const PAD_X = 2
const PAD_Y = 1.6
const ROW_GAP = 0.8
const TEXT_W = 26
const TITLE_H = 3.0
const CUE_H = 4.6
const TITLE_TEXT_SIZE = 97 // em 2.2 cm
const CUE_TEXT_SIZE = 66 // em 1.5 cm, 2 lines in 4.6 cm

const DOT_HALO_D = 5
const DOT_CORE_D = 3
const COLLAPSED_SIZE = 3 // backing morphs to the dot core size
const COLLAPSED_RADIUS = 1.5

// Depth separation (one absolute +Z per stacked layer; Flex keeps Z).
const CONTENT_Z = 0.1
const DOT_Z = 0.2
const DOT_CORE_Z = 0.08

// ─── Motion ────────────────────────────────────────────────────────────
const TWEEN_DURATION = 0.22 // s, full card <-> dot
const TEXT_FADE_SPAN = 0.6 // text is visible only in the expanded-most 60% of the morph
const BACKING_FADE_START = 0.75 // backing fades over the collapsed-most 25% of the morph
const DOT_FADE_START = 0.4 // dot fades in over the collapsed-most 60% of the morph
const PULSE_PERIOD = 1.6 // s
const PULSE_MIN = 0.6
const PULSE_MAX = 1.0

// Fixed scene-contract names.
const NAME_CARD_BODY = "CardBody"
const NAME_CARD_BACKING = "CardBacking"
const NAME_CARD_CONTENT = "CardContent"
const NAME_TITLE = "StepCardTitle"
const NAME_CUE = "StepCardCue"
const NAME_DOT = "StepCardDot"
const NAME_DOT_HALO = "DotHalo"
const NAME_DOT_CORE = "DotCore"

const TAG = "[GhostRollStepCardUI]"

// ─── Small private helpers ─────────────────────────────────────────────
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t)
  return 1 - u * u * u
}

/** Returns the direct child of `parent` named `name`, or null. */
function findDirectChild(parent: SceneObject, name: string): SceneObject | null {
  const count = parent.getChildrenCount()
  for (let i = 0; i < count; i++) {
    const child = parent.getChild(i)
    if (!isNull(child) && child.name === name) {
      return child
    }
  }
  return null
}

/** Reuses a scene-authored direct child with this exact name, else creates one on the parent's layer. */
function getOrCreateChild(parent: SceneObject, name: string): SceneObject {
  const existing = findDirectChild(parent, name)
  if (existing) {
    return existing
  }
  return createChildSceneObjectWithParentLayer(name, parent)
}

function setLocalZ(obj: SceneObject, z: number): void {
  const transform = obj.getTransform()
  const pos = transform.getLocalPosition()
  transform.setLocalPosition(new vec3(pos.x, pos.y, z))
}

function setLocalXYZ(obj: SceneObject, x: number, y: number, z: number): void {
  obj.getTransform().setLocalPosition(new vec3(x, y, z))
}

function getOrCreateRoundedRectangle(obj: SceneObject): RoundedRectangle {
  const existing = obj.getComponent(RoundedRectangle.getTypeName()) as RoundedRectangle | null
  if (existing && !isNull(existing)) {
    return existing
  }
  return obj.createComponent(RoundedRectangle.getTypeName()) as RoundedRectangle
}

function getOrCreateFlexItem(obj: SceneObject): FlexItem {
  const existing = obj.getComponent(FlexItem.getTypeName()) as FlexItem | null
  if (existing && !isNull(existing)) {
    return existing
  }
  return obj.createComponent(FlexItem.getTypeName()) as FlexItem
}

/** Standalone ElementContent (no Element on the host) with a fixed text box. */
function getOrCreateStandaloneText(
  obj: SceneObject,
  text: string,
  size: vec2,
  textSize: number,
  wrapText: boolean,
  color: vec4
): ElementContent {
  let content = obj.getComponent(ElementContent.getTypeName()) as ElementContent | null
  if (!content || isNull(content)) {
    content = addContentToElement(obj, {
      text: text,
      textAlignment: TextAlignment.Center,
      textSize: textSize,
      sizeOverride: size
    })
  }
  content.sizeOverride = size
  content.textSize = textSize
  content.textAlignment = TextAlignment.Center
  content.wrapText = wrapText
  content.paddingTop = 0
  content.paddingRight = 0
  content.paddingBottom = 0
  content.paddingLeft = 0
  content.useTextColorOverride = true
  content.textColorOverride = color
  content.text = text
  return content
}

/** Fixed-size, non-growing, non-shrinking FlexItem on the SAME object as its content component. */
function configureFixedFlexItem(obj: SceneObject, w: number, h: number): FlexItem {
  const item = getOrCreateFlexItem(obj)
  item.overrideWidth = w
  item.overrideHeight = h
  item.flexGrow = 0
  item.flexShrink = 0
  return item
}

@component
export class GhostRollStepCardUI extends BaseScriptComponent {
  // ─── Logical (pushed) state; getters read these, never visuals ─────
  private targetExpanded: boolean = true
  private titleText: string = ""
  private cueText: string = ""

  // ─── Built subtree ─────────────────────────────────────────────────
  private built: boolean = false
  private canvasController: CanvasController | null = null
  private cardBody: SceneObject | null = null
  private backing: RoundedRectangle | null = null
  private titleContent: ElementContent | null = null
  private cueContent: ElementContent | null = null
  private dotObject: SceneObject | null = null
  private dotHalo: RoundedRectangle | null = null
  private dotCore: RoundedRectangle | null = null

  // ─── Animation state ───────────────────────────────────────────────
  private updateEvent: UpdateEvent | null = null
  /** Current visual morph value: 1 = full card, 0 = dot. */
  private visual: number = 1
  private tweening: boolean = false
  private tweenFrom: number = 1
  private tweenTo: number = 1
  private tweenElapsed: number = 0
  private tweenDuration: number = 0
  private pulsing: boolean = false
  private pulseTime: number = 0
  private pulseFactor: number = PULSE_MAX

  // ─── Public API (fixed contract) ───────────────────────────────────

  /** Title becomes `Step ${stepIndex}/${stepCount}: ${title}`; cue is shown as given. */
  public setStep(stepIndex: number, stepCount: number, title: string, cue: string): void {
    this.titleText = `Step ${stepIndex}/${stepCount}: ${title == null ? "" : title}`
    this.cueText = cue == null ? "" : String(cue)
    this.pushText()
  }

  /** false collapses to the glowing dot, true expands the card. Same-state calls are no-ops. */
  public setExpanded(expanded: boolean): void {
    const next = !!expanded
    if (next === this.targetExpanded) {
      return
    }
    this.targetExpanded = next
    if (!this.built) {
      return // onAwake applies the stored state instantly at the end of the build
    }
    this.startTween()
  }

  /** The logical target state, updated immediately by setExpanded. */
  public isExpanded(): boolean {
    return this.targetExpanded
  }

  /** The exact composed title string last set ("" before any setStep). */
  public getTitleText(): string {
    return this.titleText
  }

  /** The exact cue string last set ("" before any setStep). */
  public getCueText(): string {
    return this.cueText
  }

  // ─── Lifecycle ─────────────────────────────────────────────────────

  onAwake(): void {
    this.updateEvent = this.createEvent("UpdateEvent")
    this.updateEvent.enabled = false
    this.updateEvent.bind(() => this.onUpdate())

    if (!this.build()) {
      return
    }
    this.built = true
    this.applyFinalState(this.targetExpanded)
    this.pushText()
    print(`${TAG} built`)
  }

  // ─── Build ─────────────────────────────────────────────────────────

  private build(): boolean {
    const root = this.getSceneObject()
    if (isNull(root)) {
      print(`${TAG} WARNING: no root SceneObject; card not built`)
      return false
    }

    // World-unit, Hierarchy-sorted Canvas: draw order = hierarchy order below.
    try {
      this.canvasController = new CanvasController(root)
      this.canvasController.ensure(new vec2(CARD_W, CARD_H))
    } catch (e) {
      print(`${TAG} WARNING: Canvas setup failed (${e}); continuing with Z separation only`)
    }

    // CardBody: the one host for backing + text (toggled on collapse).
    const cardBody = getOrCreateChild(root, NAME_CARD_BODY)
    setLocalXYZ(cardBody, 0, 0, 0)
    this.cardBody = cardBody

    // CardBacking FIRST (z 0): the plate.
    const backingObj = getOrCreateChild(cardBody, NAME_CARD_BACKING)
    setLocalXYZ(backingObj, 0, 0, 0)
    const backing = getOrCreateRoundedRectangle(backingObj)
    backing.size = new vec2(CARD_W, CARD_H)
    backing.cornerRadius = CARD_RADIUS
    backing.gradient = false
    backing.backgroundColor = PLATE_FILL
    backing.border = true
    backing.borderSize = PLATE_BORDER_SIZE
    backing.borderColor = PLATE_EDGE
    backing.opacity = 1
    this.backing = backing

    // CardContent AFTER the backing, one absolute +Z for the text layer.
    const contentObj = getOrCreateChild(cardBody, NAME_CARD_CONTENT)
    setLocalXYZ(contentObj, 0, 0, CONTENT_Z)
    let column = contentObj.getComponent(FlexLayout.getTypeName()) as FlexLayout | null
    if (!column || isNull(column)) {
      column = contentObj.createComponent(FlexLayout.getTypeName()) as FlexLayout
    }
    column.autoDiscoverItemsOnStart = false // must precede addItems
    column.direction = FlexDirection.Column
    column.width = CARD_W
    column.height = CARD_H
    column.paddingLeft = PAD_X
    column.paddingRight = PAD_X
    column.paddingTop = PAD_Y
    column.paddingBottom = PAD_Y
    column.rowGap = ROW_GAP
    column.justifyContent = FlexJustify.Center
    column.alignItems = FlexAlign.Center

    // StepCardTitle: standalone ElementContent + FlexItem on the same object.
    const titleObj = getOrCreateChild(contentObj, NAME_TITLE)
    this.titleContent = getOrCreateStandaloneText(
      titleObj,
      this.titleText,
      new vec2(TEXT_W, TITLE_H),
      TITLE_TEXT_SIZE,
      false,
      TITLE_WHITE
    )
    const titleItem = configureFixedFlexItem(titleObj, TEXT_W, TITLE_H)

    // StepCardCue: wraps to 2 lines; the 4.6 cm box truncates a 3rd line.
    const cueObj = getOrCreateChild(contentObj, NAME_CUE)
    this.cueContent = getOrCreateStandaloneText(
      cueObj,
      this.cueText,
      new vec2(TEXT_W, CUE_H),
      CUE_TEXT_SIZE,
      true,
      CUE_LIGHT_CYAN
    )
    const cueItem = configureFixedFlexItem(cueObj, TEXT_W, CUE_H)

    try {
      column.addItems([titleItem, cueItem])
    } catch (e) {
      print(`${TAG} WARNING: could not register text items with CardContent layout (${e})`)
    }

    // StepCardDot after CardBody (drawn on top), +Z, centred on the card.
    const dotObj = getOrCreateChild(root, NAME_DOT)
    setLocalXYZ(dotObj, 0, 0, DOT_Z)
    this.dotObject = dotObj

    const haloObj = getOrCreateChild(dotObj, NAME_DOT_HALO)
    setLocalXYZ(haloObj, 0, 0, 0)
    const halo = getOrCreateRoundedRectangle(haloObj)
    halo.size = new vec2(DOT_HALO_D, DOT_HALO_D)
    halo.cornerRadius = DOT_HALO_D / 2
    halo.gradient = false
    halo.backgroundColor = CYAN_HALO
    halo.border = false
    halo.opacity = 0
    this.dotHalo = halo

    const coreObj = getOrCreateChild(dotObj, NAME_DOT_CORE)
    setLocalXYZ(coreObj, 0, 0, DOT_CORE_Z)
    const core = getOrCreateRoundedRectangle(coreObj)
    core.size = new vec2(DOT_CORE_D, DOT_CORE_D)
    core.cornerRadius = DOT_CORE_D / 2
    core.gradient = false
    core.backgroundColor = CYAN
    core.border = false
    core.opacity = 0
    this.dotCore = core

    return true
  }

  // ─── Text ──────────────────────────────────────────────────────────

  private pushText(): void {
    if (!this.built) {
      return
    }
    if (this.titleContent && !isNull(this.titleContent)) {
      this.titleContent.text = this.titleText
    }
    if (this.cueContent && !isNull(this.cueContent)) {
      this.cueContent.text = this.cueText
    }
  }

  // ─── Collapse / expand ─────────────────────────────────────────────

  /** Starts (or reverses) the morph from the current visual value toward the target. */
  private startTween(): void {
    const to = this.targetExpanded ? 1 : 0
    this.tweenFrom = this.visual
    this.tweenTo = to
    this.tweenElapsed = 0
    this.tweenDuration = TWEEN_DURATION * Math.abs(to - this.visual)
    this.pulsing = false // pulseFactor is held so the halo does not snap

    // Both layers are live during the morph; set the visuals before enabling.
    this.applyVisual(this.visual)
    this.setObjectEnabled(this.cardBody, true)
    this.setObjectEnabled(this.dotObject, true)

    if (this.tweenDuration <= 1e-4) {
      this.finishTween()
      return
    }
    this.tweening = true
    this.setUpdateEnabled(true)
  }

  private finishTween(): void {
    this.tweening = false
    this.applyFinalState(this.tweenTo >= 0.5)
  }

  /** Snaps to a resting state (used at build time and when a tween ends). */
  private applyFinalState(expanded: boolean): void {
    this.tweening = false
    if (expanded) {
      this.visual = 1
      this.applyVisual(1)
      this.setObjectEnabled(this.cardBody, true)
      this.setObjectEnabled(this.dotObject, false)
      this.pulsing = false
      this.setUpdateEnabled(false)
    } else {
      this.visual = 0
      this.applyVisual(0)
      // CardBody is hidden; restore the backing to full card values (invisible while disabled).
      this.applyBackingFull()
      this.setObjectEnabled(this.cardBody, false)
      this.setObjectEnabled(this.dotObject, true)
      this.startPulse()
    }
  }

  /**
   * Visuals as a pure function of s (1 = card, 0 = dot), so a reversal mid-tween
   * continues from exactly what is on screen.
   */
  private applyVisual(s: number): void {
    const c = 1 - clamp01(s) // collapse amount

    if (this.backing && !isNull(this.backing)) {
      this.backing.size = new vec2(lerp(CARD_W, COLLAPSED_SIZE, c), lerp(CARD_H, COLLAPSED_SIZE, c))
      this.backing.cornerRadius = lerp(CARD_RADIUS, COLLAPSED_RADIUS, c)
      this.backing.opacity = 1 - clamp01((c - BACKING_FADE_START) / (1 - BACKING_FADE_START))
    }

    const textOpacity = 1 - clamp01(c / TEXT_FADE_SPAN)
    if (this.titleContent && !isNull(this.titleContent)) {
      this.titleContent.opacity = textOpacity
    }
    if (this.cueContent && !isNull(this.cueContent)) {
      this.cueContent.opacity = textOpacity
    }

    const dotOpacity = clamp01((c - DOT_FADE_START) / (1 - DOT_FADE_START))
    if (this.dotHalo && !isNull(this.dotHalo)) {
      this.dotHalo.opacity = dotOpacity * this.pulseFactor
    }
    if (this.dotCore && !isNull(this.dotCore)) {
      this.dotCore.opacity = dotOpacity
    }
  }

  private applyBackingFull(): void {
    if (this.backing && !isNull(this.backing)) {
      this.backing.size = new vec2(CARD_W, CARD_H)
      this.backing.cornerRadius = CARD_RADIUS
      this.backing.opacity = 1
    }
  }

  // ─── Pulse (collapsed only) ────────────────────────────────────────

  private startPulse(): void {
    // Pick the phase whose value equals the current halo factor, on the rising branch: no snap.
    const mid = (PULSE_MAX + PULSE_MIN) / 2
    const amp = (PULSE_MAX - PULSE_MIN) / 2
    const theta = Math.asin(Math.max(-1, Math.min(1, (this.pulseFactor - mid) / amp)))
    this.pulseTime = ((theta / (2 * Math.PI)) * PULSE_PERIOD + PULSE_PERIOD) % PULSE_PERIOD
    this.pulsing = true
    this.setUpdateEnabled(true)
  }

  private stepPulse(dt: number): void {
    const mid = (PULSE_MAX + PULSE_MIN) / 2
    const amp = (PULSE_MAX - PULSE_MIN) / 2
    this.pulseTime = (this.pulseTime + dt) % PULSE_PERIOD
    this.pulseFactor = mid + amp * Math.sin((2 * Math.PI * this.pulseTime) / PULSE_PERIOD)
    if (this.dotHalo && !isNull(this.dotHalo)) {
      this.dotHalo.opacity = this.pulseFactor
    }
  }

  // ─── Per-frame (one UpdateEvent, enabled only while tweening or pulsing) ─

  private onUpdate(): void {
    const raw = getDeltaTime()
    const dt = raw > 0 ? raw : 0

    if (this.tweening) {
      this.tweenElapsed += dt
      const t = this.tweenDuration > 0 ? clamp01(this.tweenElapsed / this.tweenDuration) : 1
      this.visual = lerp(this.tweenFrom, this.tweenTo, easeOutCubic(t))
      this.applyVisual(this.visual)
      if (t >= 1) {
        this.finishTween()
      }
      return
    }

    if (this.pulsing) {
      this.stepPulse(dt)
      return
    }

    this.setUpdateEnabled(false)
  }

  // ─── Guards ────────────────────────────────────────────────────────

  private setUpdateEnabled(enabled: boolean): void {
    if (this.updateEvent) {
      this.updateEvent.enabled = enabled
    }
  }

  private setObjectEnabled(obj: SceneObject | null, enabled: boolean): void {
    if (obj && !isNull(obj) && obj.enabled !== enabled) {
      obj.enabled = enabled
    }
  }
}
