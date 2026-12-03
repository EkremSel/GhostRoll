/**
 * GhostRollControlBarUI - passive Back / Next (Restart) / Replay control bar.
 *
 * Lives on the scene-authored `ControlBarRoot`. Builds its subtree in onAwake with UIKit 4.0.0
 * (System3 theme). It renders only the state pushed through its setters and reports user intent
 * through `onBack` / `onNext` / `onReplay`. It holds no domain state.
 * Size: one cohesive component (build + per-state additive styling share private button refs).
 *
 * Additive display (black = transparent, light adds light): the plate is dark and low-alpha with
 * a thin bright-cyan edge; all three buttons share one light-outline style (System3 "Secondary",
 * transparent fill), with white labels/icons, a bright-cyan hover/press highlight and a ~35%
 * brightness disabled look.
 *
 * Local layout (content faces +Z, 40 x 9 cm, not draggable):
 *   ControlBarRoot  (Canvas: World units, Hierarchy sorting)
 *     BarBacking    z 0     RoundedRectangle plate, no collider
 *     BarRow        z +0.3  FlexLayout Row
 *       BackButton    12 x 7  light outline
 *       NextButton    12 x 7  light outline (label "Next" or "Restart")
 *       ReplayButton  12 x 7  light outline
 */
import {Button} from "UIKit.lspkg/Scripts/Components/Button/Button"
import {StateName} from "UIKit.lspkg/Scripts/Components/Element"
import {ElementContent, TextAlignment} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {addContentToElement} from "UIKit.lspkg/Scripts/Components/Content/ElementContentFactory"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexDirection, FlexJustify, FlexAlign} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {RoundedRectangle} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangle"
import {RoundedRectangleVisual} from "UIKit.lspkg/Scripts/Visuals/RoundedRectangle/RoundedRectangleVisual"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"

const TAG = "[GhostRollControlBarUI]"

// ─── Theme (additive display) ───────────────────────────────────────────
const PLATE_FILL = new vec4(0.03, 0.08, 0.11, 0.4) // dark, low alpha: near-invisible on additive
const PLATE_EDGE = new vec4(0.35, 0.95, 1.0, 1.0) // thin bright-cyan edge so the panel reads
const PLATE_BORDER = 0.15

const BUTTON_STYLE = "Secondary" // System3 outline style, transparent fill (same for all three)
const WHITE = new vec4(1, 1, 1, 1) // labels + icons, full opacity
const DIM_WHITE = new vec4(1, 1, 1, 0.35) // disabled icon: ~35% brightness
const CLEAR = new vec4(0, 0, 0, 0)
const OUTLINE_IDLE = new vec4(0.85, 0.97, 1.0, 1.0) // light outline
const OUTLINE_HOVER = new vec4(0.3, 0.95, 1.0, 1.0) // bright cyan
const OUTLINE_DISABLED = new vec4(0.85, 0.97, 1.0, 0.35) // ~35% brightness
const FILL_HOVER = new vec4(0.3, 0.95, 1.0, 0.2) // cyan glow
const FILL_PRESS = new vec4(0.3, 0.95, 1.0, 0.35)
const OUTLINE_SIZE = 0.18
const OUTLINE_SIZE_HOVER = 0.26

// Geometry (cm). 3 * BUTTON_W + 2 * ROW_GAP + 2 * ROW_PAD = 40 = BAR_W.
const BAR_W = 40
const BAR_H = 9
const BAR_CORNER = 2.0
const ROW_Z = 0.3
const ROW_PAD = 1
const ROW_GAP = 1
const BUTTON_W = 12
const BUTTON_H = 7
const BUTTON_DEPTH = 1
const COLLIDER_Z = -0.5

// Typography (doctrine: body role scaled for ~159 cm).
const LABEL_TEXT_SIZE = 56
const LEADING_ICON_SIZE = 2.6

const LABEL_BACK = "Back"
const LABEL_NEXT = "Next"
const LABEL_RESTART = "Restart"
const LABEL_REPLAY = "Replay"

type BuiltButton = {button: Button; content: ElementContent | null}

/** Returns the direct child of `parent` named `name`, or null. */
function findDirectChild(parent: SceneObject, name: string): SceneObject | null {
  const count = parent.getChildrenCount()
  for (let i = 0; i < count; i++) {
    const child = parent.getChild(i)
    if (child && !isNull(child) && child.name === name) {
      return child
    }
  }
  return null
}

/** Reuses an existing direct child with this exact name, else creates one on the parent's layer. */
function getOrCreateChild(name: string, parent: SceneObject): SceneObject {
  const existing = findDirectChild(parent, name)
  return existing ?? createChildSceneObjectWithParentLayer(name, parent)
}

/** Loads one icon texture; on any miss prints a warning and returns null (text-only fallback). */
function tryLoadIcon(name: string, load: () => Texture): Texture | null {
  try {
    const texture = load()
    if (texture && !isNull(texture)) {
      return texture
    }
  } catch (e) {
    print(`${TAG} icon ${name} could not be loaded (${e}); keeping the text label only`)
    return null
  }
  print(`${TAG} icon ${name} is missing; keeping the text label only`)
  return null
}

/**
 * One light-outline look for every button, per interaction state, through the public
 * RoundedRectangleVisual setters (called after initialize(); they repaint synchronously).
 */
function styleOutlineVisual(button: Button, name: string): void {
  const visual = button.visual
  if (!(visual instanceof RoundedRectangleVisual)) {
    print(`${TAG} ${name}: visual is not a RoundedRectangleVisual; keeping the theme outline`)
    return
  }
  visual.defaultBorderType = "Color"
  visual.hoveredBorderType = "Color"
  visual.triggeredBorderType = "Color"
  visual.inactiveBorderType = "Color"
  visual.borderDefaultColor = OUTLINE_IDLE
  visual.borderHoveredColor = OUTLINE_HOVER
  visual.borderTriggeredColor = OUTLINE_HOVER
  visual.borderInactiveColor = OUTLINE_DISABLED
  visual.defaultBorderSize = OUTLINE_SIZE
  visual.hoveredBorderSize = OUTLINE_SIZE_HOVER
  visual.triggeredBorderSize = OUTLINE_SIZE_HOVER
  visual.inactiveBorderSize = OUTLINE_SIZE

  visual.defaultBaseType = "Color"
  visual.hoveredBaseType = "Color"
  visual.triggeredBaseType = "Color"
  visual.inactiveBaseType = "Color"
  visual.baseDefaultColor = CLEAR
  visual.baseHoveredColor = FILL_HOVER
  visual.baseTriggeredColor = FILL_PRESS
  visual.baseInactiveColor = CLEAR
}

/**
 * Icon tint for one state. The theme tints idle icons grey (#CCCCCC) and pressed icons darker;
 * on an additive display both read as dim, so enabled states are forced to white and the
 * inactive state to ~35% white. Runs after ElementContent's own state pass (see bindContentLook).
 */
function applyIconTint(content: ElementContent, state: string): void {
  const iconObject = content.leadingIconObject
  if (!iconObject || isNull(iconObject)) {
    return
  }
  const image = iconObject.getComponent("Component.Image") as Image
  if (!image || isNull(image) || !image.mainPass) {
    return
  }
  image.mainPass.baseColor = state === StateName.inactive ? DIM_WHITE : WHITE
}

@component
export class GhostRollControlBarUI extends BaseScriptComponent {
  // Events are class fields so peers can subscribe at any time, even before onAwake.
  private readonly backEvent = new Event<void>()
  private readonly nextEvent = new Event<void>()
  private readonly replayEvent = new Event<void>()
  public readonly onBack: PublicApi<void> = this.backEvent.publicApi()
  public readonly onNext: PublicApi<void> = this.nextEvent.publicApi()
  public readonly onReplay: PublicApi<void> = this.replayEvent.publicApi()

  // Pushed state (stored first, applied when built). Defaults: step 1, so Back is off.
  private backEnabled: boolean = false
  private nextIsRestart: boolean = false

  private built: boolean = false
  private canvasController: CanvasController | null = null
  private backButton: Button | null = null
  private nextButton: Button | null = null
  private replayButton: Button | null = null
  private nextContent: ElementContent | null = null
  /** Last interaction state of NextButton, so an icon swap keeps the right tint. */
  private nextState: string = StateName.default

  private iconBack: Texture | null = null
  private iconNext: Texture | null = null
  private iconRestart: Texture | null = null
  private iconReplay: Texture | null = null

  onAwake(): void {
    this.build()
  }

  // ─── Public API ─────────────────────────────────────────────────────

  /** false -> BackButton dimmed (inactive) and emits nothing; true -> active. */
  public setBackEnabled(enabled: boolean): void {
    this.backEnabled = !!enabled
    if (this.built) {
      this.applyBackEnabled()
    }
  }

  /** true -> Next reads "Restart" with the first_page icon; false -> "Next" with arrow_forward_ios. */
  public setNextIsRestart(isRestart: boolean): void {
    this.nextIsRestart = !!isRestart
    if (this.built) {
      this.applyNextMode()
    }
  }

  public isBackEnabled(): boolean {
    return this.backEnabled
  }

  /** The logical label of the Next button: "Next" or "Restart". */
  public getNextLabel(): string {
    return this.nextIsRestart ? LABEL_RESTART : LABEL_NEXT
  }

  /** Test hook (LEAF): the Back Button, or null before the build. */
  public getBackButton(): Button | null {
    return this.backButton
  }

  /** Test hook (LEAF): the Next/Restart Button, or null before the build. */
  public getNextButton(): Button | null {
    return this.nextButton
  }

  /** Test hook (LEAF): the Replay Button, or null before the build. */
  public getReplayButton(): Button | null {
    return this.replayButton
  }

  // ─── Build ──────────────────────────────────────────────────────────

  private build(): void {
    const root = this.getSceneObject()
    if (!root || isNull(root)) {
      print(`${TAG} no root SceneObject; control bar not built`)
      return
    }

    this.loadIcons()

    // Canvas on the root: World units, Hierarchy sorting, so creation order is draw order.
    try {
      this.canvasController = new CanvasController(root)
      this.canvasController.ensure(new vec2(BAR_W, BAR_H))
    } catch (e) {
      print(`${TAG} Canvas binding failed (${e}); continuing with Z separation only`)
    }

    // Backing first (z 0), then the row (+Z) so the buttons draw over the plate.
    if (!this.buildBacking(root)) {
      return
    }
    const row = this.buildRow(root)
    if (!row) {
      return
    }

    const back = this.buildButton(row, "BackButton", LABEL_BACK, this.iconBack, () => this.handleBack())
    const next = this.buildButton(
      row,
      "NextButton",
      this.getNextLabel(),
      this.currentNextIcon(),
      () => this.nextEvent.invoke(),
      (state) => {
        this.nextState = state
      }
    )
    const replay = this.buildButton(row, "ReplayButton", LABEL_REPLAY, this.iconReplay, () =>
      this.replayEvent.invoke()
    )

    this.backButton = back ? back.button : null
    this.nextButton = next ? next.button : null
    this.nextContent = next ? next.content : null
    this.replayButton = replay ? replay.button : null

    this.built = true
    this.applyBackEnabled()
    this.applyNextMode()
    print(`${TAG} built`)
  }

  private loadIcons(): void {
    this.iconBack = tryLoadIcon("arrow_back_ios", () => requireAsset("../Icons/arrow_back_ios.png") as Texture)
    this.iconNext = tryLoadIcon("arrow_forward_ios", () => requireAsset("../Icons/arrow_forward_ios.png") as Texture)
    this.iconRestart = tryLoadIcon("first_page", () => requireAsset("../Icons/first_page.png") as Texture)
    this.iconReplay = tryLoadIcon("replay", () => requireAsset("../Icons/replay.png") as Texture)
  }

  private buildBacking(root: SceneObject): boolean {
    try {
      const backing = getOrCreateChild("BarBacking", root)
      backing.getTransform().setLocalPosition(new vec3(0, 0, 0))
      const plate = (backing.getComponent(RoundedRectangle.getTypeName()) ||
        backing.createComponent(RoundedRectangle.getTypeName())) as RoundedRectangle
      plate.size = new vec2(BAR_W, BAR_H)
      plate.cornerRadius = BAR_CORNER
      plate.gradient = false
      plate.backgroundColor = PLATE_FILL
      plate.border = true
      plate.borderSize = PLATE_BORDER
      plate.borderColor = PLATE_EDGE
      return true
    } catch (e) {
      print(`${TAG} BarBacking could not be built (${e}); control bar not built`)
      return false
    }
  }

  private buildRow(root: SceneObject): FlexLayout | null {
    try {
      const rowObject = getOrCreateChild("BarRow", root)
      rowObject.getTransform().setLocalPosition(new vec3(0, 0, ROW_Z))
      const row = (rowObject.getComponent(FlexLayout.getTypeName()) ||
        rowObject.createComponent(FlexLayout.getTypeName())) as FlexLayout
      // Must be off before any addItems, which throws pre-init otherwise.
      row.autoDiscoverItemsOnStart = false
      row.direction = FlexDirection.Row
      row.width = BAR_W
      row.height = BAR_H
      row.paddingLeft = ROW_PAD
      row.paddingRight = ROW_PAD
      row.paddingTop = ROW_PAD
      row.paddingBottom = ROW_PAD
      row.columnGap = ROW_GAP
      row.justifyContent = FlexJustify.Center
      row.alignItems = FlexAlign.Center
      return row
    } catch (e) {
      print(`${TAG} BarRow could not be built (${e}); control bar not built`)
      return null
    }
  }

  /**
   * One 12 x 7 cm System3 Rectangle light-outline button with a companion ElementContent and a
   * FlexItem, all on the same SceneObject (avoids the naked-FlexItem scale trap). Returns null on
   * failure. `onState` (optional) observes every interaction state after the icon tint is applied.
   */
  private buildButton(
    row: FlexLayout,
    name: string,
    label: string,
    icon: Texture | null,
    onTrigger: () => void,
    onState?: (state: string) => void
  ): BuiltButton | null {
    try {
      const object = getOrCreateChild(name, row.getSceneObject())

      const button = (object.getComponent(Button.getTypeName()) ||
        object.createComponent(Button.getTypeName())) as Button
      button.setVariant({theme: "System3", shape: "Rectangle", style: BUTTON_STYLE})
      button.size = new vec3(BUTTON_W, BUTTON_H, BUTTON_DEPTH)
      button.colliderFitElement = false
      button.colliderSize = new vec3(BUTTON_W, BUTTON_H, BUTTON_DEPTH)
      button.colliderCenter = new vec3(0, 0, COLLIDER_Z)
      button.initialize()
      // Wire right after initialize, never from a deferred update.
      button.onTriggerUp.add(() => onTrigger())
      styleOutlineVisual(button, name)

      let content = object.getComponent(ElementContent.getTypeName()) as ElementContent | null
      if (content && !isNull(content)) {
        content.text = label
        content.leadingIcon = icon
        content.textAlignment = TextAlignment.Center
        content.textSize = LABEL_TEXT_SIZE
      } else {
        content = addContentToElement(object, {
          text: label,
          leadingIcon: icon ?? undefined,
          textAlignment: TextAlignment.Center,
          textSize: LABEL_TEXT_SIZE
        })
      }
      content.leadingIconSize = LEADING_ICON_SIZE
      this.bindContentLook(button, content, onState)

      const item = (object.getComponent(FlexItem.getTypeName()) ||
        object.createComponent(FlexItem.getTypeName())) as FlexItem
      item.overrideWidth = BUTTON_W
      item.overrideHeight = BUTTON_H
      item.flexGrow = 0
      item.flexShrink = 0
      row.addItems([item])

      return {button, content}
    } catch (e) {
      print(`${TAG} ${name} could not be built (${e})`)
      return null
    }
  }

  /**
   * Labels: white RGB in every state through the public text-colour override; the theme's state
   * alpha still applies (1 when enabled, 0.35 when inactive). Icons: re-tinted after each state
   * change. The state subscription is made inside ElementContent.onInitialized (a replay event),
   * i.e. after ElementContent subscribed its own colour pass, so this tint always lands last; the
   * button's state event also replays, so the current state is applied immediately.
   */
  private bindContentLook(button: Button, content: ElementContent, onState?: (state: string) => void): void {
    content.useTextColorOverride = true
    content.textColorOverride = WHITE
    content.onInitialized.add(() => {
      button.onStateChanged.add((state: StateName) => {
        applyIconTint(content, state)
        if (onState) {
          onState(state)
        }
      })
    })
  }

  // ─── State application ──────────────────────────────────────────────

  private currentNextIcon(): Texture | null {
    return this.nextIsRestart ? this.iconRestart : this.iconNext
  }

  private applyBackEnabled(): void {
    const button = this.backButton
    if (!button || isNull(button)) {
      return
    }
    try {
      button.inactive = !this.backEnabled
    } catch (e) {
      print(`${TAG} could not apply back enabled state (${e})`)
    }
  }

  private applyNextMode(): void {
    const content = this.nextContent
    if (!content || isNull(content)) {
      return
    }
    try {
      content.text = this.getNextLabel()
      content.leadingIcon = this.currentNextIcon()
      // The icon setter re-applies the theme tint synchronously; restore ours for the current state.
      applyIconTint(content, this.nextState)
    } catch (e) {
      print(`${TAG} could not apply next/restart mode (${e})`)
    }
  }

  // ─── Intent ─────────────────────────────────────────────────────────

  /** Double guard: the Button is inactive when disabled, and the stored flag is checked too. */
  private handleBack(): void {
    if (!this.backEnabled) {
      return
    }
    this.backEvent.invoke()
  }
}
