---
status: approved
---

# Design brief: Ghost Roll

<!-- Filled in from the learner's interview answers. Values the learner didn't choose are marked (default). -->

## The one spatial moment
I'm on my mat, watching from the partner's right side near the feet. A training partner lies on their back, and a glowing cyan "ghost" kneels in the passer's spot and demonstrates one step of the knee-slice pass on them, with glowing markers showing exactly where my hands and knee go. When the step ends, the ghost fades and the markers stay, so I can step into its spot and drill it; I pinch Next for the next step.

## Why it belongs on glasses
- Uses: draws in the world (partner, ghost and markers sit on my real mat at real size); leaves your body free (hands free to drill, eyes up). The real version also shares your view (it tracks my actual partner).
- Why it's better than the phone or laptop version: with a phone you prop it on the floor, pause a video with sweaty hands, and only get one flat camera angle. Here the move happens on the mat in front of me, I can walk around it to see any angle, and I go from watching to doing without touching a screen.

## Product or overlay
- Type: product. The virtual coach (ghost, partner and markers) is the experience.
- What the real version would sense: my actual training partner's body, via body tracking, with the partner's agreement and nothing recorded.
- Stand-in for the preview: a virtual training partner: a light-grey dummy lying on its back on the mat. The ghost and markers attach to the dummy instead of a tracked person.

## Where things live
- Sides, everywhere in this brief: the ghost's left/right are the ghost's own; the partner's left/right are the partner's own. They face each other, so the partner's right side is on the ghost's left.
- Where the user is looking during the main task: the main action area (the partner's hips, the knee line, and the ghost's knee and hands, about 80 cm across), roughly 1.5 m away and slightly below eye level, viewed at about 45 degrees from the partner's right side near the feet. I'm kneeling, eyes about 75 cm above the mat, looking slightly down at the partner. I can walk around for other angles, but the Lens starts me here.
- Virtual partner (dummy): lying on its back on the floor, feet toward the passer's spot, real adult size (about 175 cm long, default), light grey so it shows on the additive display. Anchored on the floor in front of the user at start so its hips are about 1.5 m away, seen from its right side near the feet at about 45 degrees. The dummy stays still; the ghost's arm may pass through it slightly.
- Ghost: kneels at the partner's feet in the passer's position (the spot I'll take to drill), real size, translucent glowing cyan.
- Markers: glowing rings, about 10 cm across (default), on the partner and the mat at the contact points for the current step.
- Step card: on a low stand about 40 cm above the mat, beside the outside of the partner's left knee (the ghost's right, a side the ghost never moves to), tilted up to face both my watching spot and the ghost's spot. From my watching spot it sits about 13 degrees off the knee line, inside the view; from the ghost's spot it's pinched at a distance. About 30 x 15 cm (default). Shows "Step 2/5: Knee slice" plus a one-line cue.
- Buttons: Back, Next, Replay, on the same stand directly under the step card, big targets, 12 cm each.

## Hands and input
- Next: pinch the Next button to play the next step. On step 5, Next reads "Restart" and goes back to step 1.
- Back: pinch the Back button to go to the previous step. Back is greyed out on step 1.
- Replay: pinch the Replay button to replay the current step at half speed.
- Targets are big and highlight when aimed at.
- Only the buttons catch pinches; the ghost, dummy and markers don't block them (default).
- Voice (if any) and the button that does the same job: none. No voice, no custom gestures.

## When things show
- Step card: shows at the start of each step, then shrinks to a small dot while the ghost moves, and comes back when the ghost fades so I can read the cue while I drill.
- Buttons: Back, Next and Replay stay visible the whole time, including while the card is a dot.
- Ghost: shows and animates during the step, fades out when the step ends.
- Markers: glow only for the current step and stay after the ghost fades, until Next or Back.
- Sound: a soft chime plays at the end of each step.
- If something needs attention out of view: if I turn away from the mat, a small arrow points back to it.

## The technique: right-knee slice, finishing on the partner's right side
Sides as defined under Where things live: the ghost's own left/right, the partner's own left/right (the partner's right side is on the ghost's left).
1. Grips: the ghost's right hand on the partner's collar; the ghost's left hand on the partner's right pants leg at the knee, pinning that leg. Markers: collar, partner's right knee (pants grip).
2. Step in: the ghost's right knee steps between the partner's legs and lands on the partner's right thigh at the knee line. Marker: knee line on the right thigh.
3. Slice: the right knee slices across the thigh to the mat, hips low and heavy, left leg trailing back. Marker: knee landing spot on the mat.
4. Underhook: the ghost's right arm underhooks the partner's far (left) arm. No crossface: one arm can't do both. Marker: far arm underhook point.
5. Finish: the knee comes free and the ghost settles into side control on the partner's right side. Marker: side-control position at the partner's right side.

## Done criteria
Each one can be checked in Lens Studio's preview.
1. At start, from kneeling height (eyes about 75 cm above the mat), looking slightly down, the virtual partner lies on the mat with its hips about 1.5 m away, seen from its right side near the feet at about 45 degrees, with the "Step 1/5" card and the Back, Next and Replay buttons on a low stand beside the outside of its left knee.
2. Pinching Next plays the ghost through the next step on the partner, and the card counts up through all 5 steps; Back returns to the previous step. Back is greyed out on step 1; on step 5, Next reads "Restart" and returns to step 1.
3. Each step shows its markers on the right spots (collar and partner's right knee, knee line, mat landing spot, far arm, side-control position), and only for that step.
4. Replay plays the current step again at half speed.
5. At the end of each step the ghost fades and the markers stay; walking around the preview, the partner, ghost and markers stay fixed on the mat at real size.

## Out of scope
- Tracking a real partner's body (the preview uses the virtual partner).
- Scoring or correcting my form.
- Techniques other than the knee-slice pass.
- Voice control and multiplayer.

## Risks and open questions
- Real body tracking on glasses is unproven: feel unproven.
- The full partner (about 175 cm) won't fit in the narrow view at once; the design is centered on the hips and knee line so the key action stays in view.
- Ghost animation: a realistic human animation may be hard to generate; a stylized glowing figure is acceptable as long as the knee, hands and hips read clearly.
- Card placement: outside the partner's left knee, the card sits about 13 degrees off the knee line from the watching spot, inside the narrow view (about 16 degrees each side), and clear of the ghost's kneeling spot. From the ghost's spot it's about 80 cm away, so it's pinched at a distance rather than reached. Check in the preview that the card reads clearly from both spots.

## Build notes for CLAD
- Build for SPECS so it runs and can be demonstrated in Lens Studio's preview. No SPECS device is available.
- Use Spectacles Interaction Kit (SIK) and UI Kit for all interactions, so they work with the mouse in Interactive Preview and with LEAF.
- Build any stand-in exactly as described above, and keep it obvious in the scene.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content to be seen; keep text light and readable from where the user stands.
- Get the basic flow working first, then add detail.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** Record a video under 3 minutes of your Lens in the preview, public on YouTube. Make your repo public with your Lens Studio project and this `devpost/` folder. Details are on the hackathon site: https://learn-specs.devpost.com/resources
