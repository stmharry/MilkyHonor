import * as T from 'three'
import { contact } from '../contact.ts'
import { clamp, decay, mix, TAU } from '../math.ts'
import type { Actor, OtherRole } from '../contracts.ts'
import type { Point } from '../mesh.ts'
import { Finish, type Surface } from './surface.ts'
import { DetailBuilder, type Levels } from '../detail.ts'
import { applyTurns, Turn } from './turns.ts'

const templates=new Map<OtherRole,Levels>()
export function clearCompanionCache(){templates.clear()}

// Preserve the per-character phase offsets of the supplied animations.
const roles = [
  'frog','egg','dog','rooster','fish','sigma','trickster','veil','mouse',
  'little','bean','powder','cat','rabbit','soy','tea','bottle','mai',
]
export const ink = 0x241829, ivory = 0xffedc2, gold = 0xfab547
export const sides = [-1,1]
const flash = new T.Color(0xff7836)
const {sin, cos, abs, max} = Math

export function wash(bottom:number, top:number, floor:number, height:number) {
  const low = new T.Color(bottom), high = new T.Color(top), c = new T.Color()
  return (_:number,y:number) => c.copy(low).lerp(high,clamp((y-floor)/height))
}

interface Motion {
  turntable?:boolean
  slot?:0|1|2
  castAge?:number
  finishing:boolean
  groundLift?:number
  punchAt?:T.Vector3
  halt:number
  glance:number
  climb?:number
  t:number
  punch:number
  run:number
  step:number
  air:number
  action:number
  talk:number
  glide:number
  carry:number
  charge:number
}

/** Every part is sculpted in the same rest space, then attached to a pivot.
 * Even the glints, claws and moving trinkets share one draw. */
export class Rig extends DetailBuilder {
  private joints:T.Bone[] = []
  private origins:Point[] = []
  private motions:((m:Motion)=>void)[] = []
  private turns:Turn[] = []
  private root = new T.Group()
  private model = new T.Group()
  body:T.Bone
  head:T.Bone
  private seed:number
  private finishMap=new Finish()
  /** Mark newly authored vertices. Save positions.length before sculpting
   * the part. Later marks can pick out a polished edge within the panel. */
  coat(start:number,kind:Surface) {
    if(!this.cached)this.finishMap.areas.push({start,end:this.positions.length,kind})
  }
  private inkColor?:T.Color
  private marks?:Float32Array

  constructor(private role:OtherRole, hip:number, neck?:number) {
    super(templates.get(role))
    this.root.name = role
    this.root.userData.role=role
    this.seed = roles.indexOf(role)*1.41
    if (abs(this.seed%3.98-2.65)<.15) this.seed+=.28
    this.root.add(this.model)
    this.body = this.joint('body',[0,hip,0],this.model)
    this.head = neck ? this.joint('head',[0,neck,0],this.body) : this.body
    this.at(this.body)
  }

  at(bone:T.Bone) {
    const i = this.joints.indexOf(bone)
    this.bind = () => [i]
  }

  joint(name:string, origin:Point, parent:T.Object3D = this.head) {
    const bone = new T.Bone()
    bone.name = name
    bone.position.set(...origin)
    const index = this.joints.indexOf(parent as T.Bone)
    if (index>=0) bone.position.sub(new T.Vector3(...this.origins[index]))
    this.joints.push(bone)
    this.origins.push(origin)
    parent.add(bone)
    this.at(bone)
    return bone
  }

  motion(fn:(m:Motion)=>void) { this.motions.push(fn) }

  /** The angles of a joint, shared by every hook that moves it. They reach
   * the joint after the last hook, or earlier through applyTurns. */
  turn(node:T.Object3D, order?:T.EulerOrder) {
    let turn = this.turns.find(t=>t.node===node)
    if (!turn) this.turns.push(turn = new Turn(node))
    if (order) turn.order = order
    return turn
  }

  // Interpolate the outline distance across the mesh before shading it.
  // A separate, nearly touching layer can expose triangles during a bend.
  motif(start:number,ink:number,distance:(x:number,y:number,z:number)=>number, gain=1) {
    this.inkColor=new T.Color(ink).multiplyScalar(gain)
    if(this.cached)return
    const values=new Float32Array(this.positions.length/3).fill(1)
    for(let i=start/3;i<values.length;i++){
      values[i]=distance(this.positions[i*3],this.positions[i*3+1],this.positions[i*3+2])
    }
    this.marks=values
  }

  feet(x:number,height:number,color:number,shoe:number,r=.13,z=0) {
    for(const s of sides) {
      const cx = s*x
      const leg = this.joint('leg.'+s,[cx,height,z],this.model)
      const knee:Point = [cx,(height+r)*.5,z]
      this.beam(knee,[cx,height+.063,z],r*.71,color,r*.85,10)
      const calf = this.joint('knee.'+s,knee,leg)
      this.oval(knee,[r*.73,r*.73,r*.73],color,undefined,10)
      this.beam([cx,r,z],knee,r*.67,color,r*.71,10)
      const foot = this.joint('boot.'+s,[cx,.83*r,z],calf)
      const legTurn=this.turn(leg), calfTurn=this.turn(calf), footTurn=this.turn(foot)
      this.oval([cx,.69*r,z+.22*r],[r*.72,r*.669,r*1.01],shoe,[0,s*.27,0])
      for(const d of [-1,0,1])this.oval([cx+d*.63*r,.34*r,z+1.48*r],
          [.54*r,.31*r,1.31*r],d===0?gold:shoe,[.023,.385*d,0],10)
      this.motion(({run,step,air,charge})=>{
        const lift = max(0,s*sin(step))
        const bend = 1.08*lift*run+.65*air+.84*charge
        const stride = -s*.81*run*cos(step)-air*(.21+s*.62)
        legTurn.set(stride-bend*.56,0,s*(air*.22+charge*.23))
        calfTurn.x = bend
        const shorten = (height-r)*(1-cos(stride))
        leg.position.y = height+.074*lift*run-.8*shorten*run-.03*charge
        footTurn.x = -stride*.78-bend*.26
      })
    }
    this.at(this.body)
  }

  /** Returns the wrist with its batch active for props and paws. */
  arm(s:number, shoulder:Point, wrist:Point, width:number, sleeve:number, paw:number) {
    const arm = this.joint('arm.'+s,shoulder,this.body)
    const elbow:Point = [mix(shoulder[0],wrist[0],.55),mix(shoulder[1],wrist[1],.5),
      mix(shoulder[2],wrist[2],.36)]
    this.beam(shoulder,elbow,width,sleeve,width*.86,10)
    this.oval(shoulder,[width,width*1.1,width],sleeve)
    const fore = this.joint('elbow.'+s,elbow,arm)
    this.oval(elbow,[width*.87,width*.87,width*.87],sleeve,undefined,10)
    this.beam(elbow,wrist,width*.86,sleeve,width*.72,10)
    const hand = this.joint('hand.'+s,wrist,fore)
    this.oval(wrist,[width*.99,width*1.08,width*1.06],paw)
    const armTurn=this.turn(arm), foreTurn=this.turn(fore), handTurn=this.turn(hand)
    this.motion(({t,run,step,air,glide,talk,action,charge,punch})=>{
      const reach = action*(s*punch<0 ? .32 : 1)
      const swing = s*.68*cos(step)*run
      armTurn.set(swing-.13-talk*(.36+.2*sin(t*7+s))-reach*1.31+.55*charge,
        s*.24*reach,s*(.08+.06*sin(t*2+s)+.49*air+.68*glide+.21*charge))
      foreTurn.x = -(.45*run+.49*talk+.29*charge)*(1-reach)
      handTurn.x = -.76*(armTurn.x+foreTurn.x)
      hand.scale.setScalar(1+.14*reach)
    })
    return hand
  }

  finish(roughness=.62,tumbles=true,refine?:(mesh:T.SkinnedMesh)=>void):Actor {
    const mat = new T.MeshStandardMaterial({vertexColors:true,roughness})
    const mesh = new T.SkinnedMesh(this.cached?.full??this.geometry(),mat)
    if(this.marks){
      const values=new Float32Array(this.positions.length/3).fill(1)
      values.set(this.marks)
      mesh.geometry.setAttribute('mark',new T.BufferAttribute(values,1))
    }
    const inkColor=this.inkColor
    if(inkColor){
      mat.onBeforeCompile=shader=>{
        shader.uniforms.inkColor={value:inkColor}
        shader.vertexShader='attribute float mark; varying float markDistance;\n'+shader.vertexShader
          .replace('#include <begin_vertex>','#include <begin_vertex>\nmarkDistance=mark;')
        shader.fragmentShader='uniform vec3 inkColor;varying float markDistance;\n'+shader.fragmentShader
          .replace('#include <color_fragment>',`
            #include <color_fragment>
            float width=max(fwidth(markDistance)*.56,.016);
            diffuseColor.rgb=mix(inkColor,diffuseColor.rgb,smoothstep(-width,width,markDistance));`)
      }
      mat.customProgramCacheKey=()=>'companion-mark'
    }
    if(!this.cached)this.finishMap.paint(mesh)
    this.finishMap.apply(mesh)
    mesh.name = this.root.name
    mesh.userData.role=this.role
    // A conservative local bound covers leaps, rolls and extended limbs.
    // Three can cull the whole rig in the colour and shadow passes without
    // reskinning thousands of vertices to find a new sphere each frame.
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1.05,0),3.8)
    mesh.castShadow = mesh.receiveShadow = true
    this.model.add(mesh)
    this.model.updateMatrixWorld(true)
    mesh.bind(new T.Skeleton(this.joints))
    const levels=this.cached??this.levels(mesh.geometry)
    if(!this.cached){
      // Finish both index lists and the shared normals before publication.
      refine?.(mesh)
      templates.set(this.role,levels)
    }
    const {body,head,model,root,motions,turns} = this
    const bodyTurn=this.turn(body), headTurn=this.turn(head), modelTurn=this.turn(model)
    let settle=contact(root,model,mesh)
    const detail=(low:boolean)=>{mesh.geometry=low?levels.compact:levels.full}
    const useBattleGeometry=()=>{
      mesh.geometry=levels.battle
      // Packed battle vertices have new indices, including foot contacts.
      settle=contact(root,model,mesh)
    }
    const hip = body.position.y, split = body!==head
    // V8 boxes each number stored in a closure variable. Keep them as fields.
    const gait={t:this.seed,step:0,speed:0,air:0,lean:0}
    const dart=this.role==='dog'||this.role==='cat'||this.role==='fish'||this.role==='veil'
    const raiseGaze=this.role==='mai'?.33:this.role==='sigma'?.446:this.role==='soy'?.11:this.role==='veil'?.08:.086
    // Motion hooks consume a single synchronous sample per character.
    const motion:Motion = {
      turntable:undefined,slot:undefined,castAge:undefined,groundLift:undefined,
      punchAt:undefined,climb:undefined,
      finishing:false,halt:0,glance:0,t:gait.t,punch:0,run:0,step:0,air:0,action:0,talk:0,
      glide:0,carry:0,charge:0,
    }
    const actor:Actor = {root,detail,useBattleGeometry,animate(dt,pose){
      const t = gait.t += dt
      const {speed=0,stance,slam=0,charge=0,hurt=0,punch=0,swing=0,look=0}=pose
      const roll=tumbles?(pose.roll??0):0
      const action = max(abs(punch),abs(swing),slam)
      const glide = +(stance==='glide'), stun = +(stance==='stun')
      const runSpeed = gait.speed = mix(gait.speed,clamp(speed/5.8),decay(14,dt))
      const air = gait.air = mix(gait.air,pose.air??0,decay(17,dt))
      const lean = gait.lean = mix(gait.lean,stance==='ponder'?1:stance==='proud'?-.72:0,decay(6,dt))
      const run = runSpeed*(1-air)
      const step = gait.step += dt*(5+9*run)*clamp(run*6)
      const breath = sin(2.68*t)
      const talk = pose.mouth ?? (stance==='talk' ? .55+.44*sin(t*15) : 0)
      const duck = .13*charge+.12*slam+.13*stun
      const bob = .016*breath+.11*run*sin(step)**2+.03*talk
      body.position.y = hip+bob-duck
      const nod = .04*breath+.19*lean+.24*stun+.07*talk
      const turn = .07*sin(t*.86)+look
      bodyTurn.set(.16*run+.19*air+.27*charge+.13*action-.15*hurt+(split?0:nod),
        -.18*run*cos(step)+.31*punch-.7*swing+(split?0:turn),
        .06*run*sin(step)+.029*sin(1.7*t)+.08*lean)
      if(split) headTurn.set(nod-.12*run-(pose.battle?raiseGaze:0),turn,.045*sin(2*t)-.14*lean)
      const dodge=sin(Math.PI*roll)
      modelTurn.x = dart?-.09*dodge:TAU*roll
      model.scale.set(1+.115*dodge,1-(dart?.25:.31)*dodge,1+(dart?.216:-.124)*dodge)
      model.position.y = .95*(1-cos(TAU*roll))*model.scale.y+.07*dodge
      if(pose.climb!==undefined){
        bodyTurn.z+=.11*sin(pose.climb)
        bodyTurn.x=dart?-.93:-.16
        if(split)headTurn.x=-.18
      }
      motion.turntable = pose.turntable
      motion.slot = pose.slot
      motion.castAge = pose.castAge
      motion.carry = pose.carry??0
      motion.finishing = !!pose.contact
      motion.punchAt = pose.punchAt
      motion.halt = pose.halt??0
      motion.glance = pose.glance??0
      motion.climb = pose.climb
      motion.t = t
      motion.punch = punch
      motion.run = run
      motion.step = step
      motion.air = air
      motion.action = action
      motion.talk = talk
      motion.glide = glide
      motion.charge = charge
      for(let i=0;i<motions.length;i++) motions[i](motion)
      applyTurns(turns)
      if(roll>0&&roll<1)settle((dart?.141:.07)*dodge)
      else if(motion.groundLift!==undefined)settle(motion.groundLift)
      mat.emissive.copy(flash).multiplyScalar(hurt)
    }}
    // Motion closures retain their rig. Release the construction buffers
    // after copying both index ranges and skin weights into typed arrays.
    this.positions=[]; this.colors=[]; this.indices=[]
    this.bones=[]; this.weights=[]
    this.bind=undefined
    this.marks=undefined
    actor.animate(0,{})
    return actor
  }
}
