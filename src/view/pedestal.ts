import { Group, type Scene } from 'three'
import { RECALL_SECONDS } from '../sim/rules.ts'
import type { Recall, Signature } from '../sim/types.ts'
import { Ink } from './effects/ink.ts'
import { recallBurst, recallChannel } from './effects/recalls.ts'
import { signaturePulse } from './effects/style.ts'

// Keep the effects separate from the rotating rig. The framing code measures
// the actor, so neither a rising gem nor the outermost ring can move the lens.
export class Pedestal {
  readonly root = new Group()
  private ink = new Ink(this.root, 2048)
  private start = 0
  private signature?: Signature
  private recall: Recall = 'classic'

  constructor(scene: Scene) {
    this.root.name = 'Wardrobe preview'
    this.root.visible = false
    this.root.position.y = 0.025
    scene.add(this.root)
  }

  play(now: number, recall: Recall, signature?: Signature) {
    this.start = now
    this.signature = signature
    this.recall = recall
    this.root.visible = true
    this.root.scale.setScalar(signature ? 1.48 : 1.26)
  }

  stop() {
    if (!this.root.visible) return
    this.ink.begin(false)
    this.ink.end()
    this.root.visible = false
  }

  draw(now: number, reduced: boolean) {
    if (!this.root.visible) return
    const elapsed = now - this.start
    const ink = this.ink
    ink.begin(reduced)
    const centre = ink.at(0, 0)
    if (this.signature) {
      if (elapsed >= 1.12) return this.stop()
      signaturePulse(ink, centre, this.signature, elapsed / 1.12)
    } else if (elapsed < RECALL_SECONDS) {
      recallChannel(ink, centre, this.recall, elapsed / RECALL_SECONDS, elapsed)
    } else {
      const after = elapsed - RECALL_SECONDS
      if (after >= 0.6) return this.stop()
      recallBurst(ink, centre, this.recall, after / 0.6)
    }
    ink.end()
  }

  dispose() {
    this.ink.dispose()
    this.root.removeFromParent()
  }
}
