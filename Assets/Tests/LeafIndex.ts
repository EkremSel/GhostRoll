/**
 * LeafIndex.ts - registers the Ghost Roll LEAF scenarios (one per done criterion in
 * devpost/design-brief.md, plus IK reach and the off-screen arrow). Run them from the LEAF panel.
 */
import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {GhostRollC1StartLayoutScenario} from "./GhostRollC1StartLayoutScenario"
import {GhostRollC2StepFlowScenario} from "./GhostRollC2StepFlowScenario"
import {GhostRollC3MarkersScenario} from "./GhostRollC3MarkersScenario"
import {GhostRollC4ReplayScenario} from "./GhostRollC4ReplayScenario"
import {GhostRollC5FadeFixedScenario} from "./GhostRollC5FadeFixedScenario"
import {GhostRollIKReachScenario} from "./GhostRollIKReachScenario"
import {GhostRollArrowScenario} from "./GhostRollArrowScenario"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {id: "ghostroll-c1-start-layout", typename: GhostRollC1StartLayoutScenario.getTypeName()},
    {id: "ghostroll-c2-step-flow", typename: GhostRollC2StepFlowScenario.getTypeName()},
    {id: "ghostroll-c3-markers", typename: GhostRollC3MarkersScenario.getTypeName()},
    {id: "ghostroll-c4-replay", typename: GhostRollC4ReplayScenario.getTypeName()},
    {id: "ghostroll-c5-fade-fixed", typename: GhostRollC5FadeFixedScenario.getTypeName()},
    {id: "ghostroll-ik-reach", typename: GhostRollIKReachScenario.getTypeName()},
    {id: "ghostroll-extra-offscreen-arrow", typename: GhostRollArrowScenario.getTypeName()},
  ]
}
