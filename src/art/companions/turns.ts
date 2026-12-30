import type { EulerOrder, Object3D, Vector3 } from 'three'

/** Joint angles held as plain numbers until the pose is complete.
 * Bone.rotation is a set of accessors. Every read boxes a number and every
 * write rebuilds the quaternion, so pose hooks work on these fields instead. */
export class Turn {
  // Start as floating point. An empty or integer first value makes V8 keep
  // these fields as tagged references and box every later angle.
  x=NaN
  y=NaN
  z=NaN
  constructor(readonly node:Object3D, public order:EulerOrder=node.rotation.order) {
    const {x,y,z}=node.rotation
    this.x=x; this.y=y; this.z=z
  }
  set(x:number,y:number,z:number) {
    this.x=x; this.y=y; this.z=z
  }
}

/** Write finished angles to their joints. Each set of angles travels as one
 * object, so V8 has no numbers to box when it leaves these calls out of line. */
export function applyTurns(turns:readonly Turn[]) {
  for(let i=0;i<turns.length;i++){
    const turn=turns[i]
    // Three reads only x, y and z here.
    turn.node.rotation.setFromVector3(turn as unknown as Vector3,turn.order)
  }
}
