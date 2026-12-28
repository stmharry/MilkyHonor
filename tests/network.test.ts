import assert from 'node:assert/strict'
import {once} from 'node:events'
import {test, type TestContext} from 'node:test'
import {setTimeout as wait} from 'node:timers/promises'
import type {Duplex} from 'node:stream'
import {createHost} from '../server/http.ts'
import {Snapshots} from '../server/snapshots.ts'
import {Rooms, type Engine, type Peer} from '../server/rooms.ts'
import {Client} from '../src/net/client.ts'
import {decodeReply,expand, type Reply} from '../src/net/protocol.ts'
import type {Room} from '../src/net/api.ts'
import {unit} from '../src/sim/units.ts'
import type {Frame,Input,PickConfig,Session} from '../src/sim/types.ts'

const pick:PickConfig={team:0,hero:'frog',spell:'flash',lane:'mid',name:'A'}
function initial():Frame {
  const hero=unit(1,'hero',0,{x:3,z:15})
  const enemy=unit(2,'hero',1,{x:5,z:15})
  hero.hero='frog'
  enemy.hero='cat'
  enemy.head='exam'
  enemy.face='shades'
  enemy.back='cape'
  return {
    tick:0, time:0, mode:'duel', winner:null, units:[hero,enemy], roster:[hero,enemy],
    zones:[], walls:[], events:[], shots:[], kills:[0,0], tyrant:[0,0], vanguard:[0,0], runes:[0],
  }
}
const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v))

test('delta codec tracks nested mutation and forgets fields and entities behind fog',()=>{
  const snapshots=new Snapshots()
  const f=initial()
  snapshots.update(f)
  const start=copy(f)
  f.tick=2
  f.units[0].score.damage=80
  f.units[0].buffs.root={until:3,value:1,source:2}
  f.units.pop()
  const red=f.roster[1]
  delete red.head
  red.x=red.z=-1
  const delta=copy(snapshots.update(f))
  assert(JSON.stringify(delta).length<JSON.stringify(f).length)
  const second=expand(start,delta)
  assert.deepEqual(second,copy(f))
  assert.throws(()=>expand(second,delta))
  f.tick=4
  f.units.unshift(red)
  delete f.units[1].buffs.root
  assert.deepEqual(expand(second,copy(snapshots.update(f))),copy(f))
  assert.equal(start.roster[1].x,5)
})

function fixture():Engine {
  const world=initial()
  return {
    world,players:[1,2],
    view:()=>world,
    setBot(id,enabled) { world.roster[id-1].bot=enabled },
    input() {},
    step() {
      world.tick++
      world.time=world.tick*.05
    },
  }
}

test('slow peers recover with a full baseline, server caps catch-up and delivers terminal tick',()=>{
  const game=fixture(), rooms=new Rooms(()=>game)
  const received:Reply[]=[]
  let buffered=0
  const peer:Peer={send:s=>received.push(decodeReply(s)),buffered:()=>buffered,close(){}}
  rooms.handle(peer,{type:'create',mode:'classic',pick},0)
  // Keep the team's delta stream advancing while only this peer stalls.
  const second:Peer={send(){},buffered:()=>0,close(){}}
  const code=(received[0] as Extract<Reply,{type:'room'}>).room.code
  rooms.handle(second,{type:'join',code,pick},0)
  rooms.handle(second,{type:'ready',ready:true},0)
  rooms.handle(peer,{type:'start'},0)
  assert.equal(received.at(-1)?.type,'frame')
  assert.equal(rooms.handle({...second},{type:'join',code,pick},1),'started')
  buffered=100_000
  rooms.update(5000)
  assert.equal(game.world.tick,4)
  buffered=0
  rooms.update(5100)
  const rebase=received.at(-2),last=received.at(-1)
  assert(rebase?.type==='frame' && last?.type==='delta')
  assert.equal(rebase.frame.tick,5)
  assert.equal(expand(rebase.frame,last.delta).tick,6)
  game.step=()=>{game.world.tick++;game.world.winner=1}
  rooms.update(5150)
  const end=received.at(-1)
  assert(end?.type==='delta')
  assert.equal(end.delta.winner,1)
  rooms.update(8000)
  assert.equal(game.world.tick,7)
})

async function until(condition:()=>unknown) {
  const deadline=performance.now()+4000
  while (!condition()) {
    assert(performance.now()<deadline,'Network event timed out')
    await wait(10)
  }
}

async function players(t:TestContext,host:ReturnType<typeof createHost>) {
  const sockets:Duplex[]=[]
  host.server.on('upgrade',(_,socket)=>sockets.push(socket))
  host.server.listen(0,'127.0.0.1')
  await once(host.server,'listening')
  t.after(()=>host.close())
  const address=host.server.address()
  assert(address && typeof address!=='string')
  const url='127.0.0.1:'+address.port
  function user() {
    const statuses:string[]=[], errors:string[]=[], sessions:Session[]=[]
    const u={room:undefined as Room|undefined,key:'',statuses,errors,sessions}
    const client=new Client({
      status:s=>statuses.push(s),
      error:e=>errors.push(e),
      room:(room,key)=>{u.room=room;u.key=key},
      play:s=>sessions.push(s),
    })
    t.after(()=>client.dispose())
    client.connect(url)
    return Object.assign(u,{client})
  }
  const a=user()
  await until(()=>a.statuses.includes('open'))
  a.client.create('duel',pick)
  await until(()=>a.room)
  const b=user()
  await until(()=>b.statuses.includes('open'))
  b.client.join(a.room!.code,{...pick,team:1,name:'B',hero:'powder'})
  await until(()=>a.room?.members.length===2 && b.room)
  b.client.ready(true)
  await until(()=>a.room?.members[1].ready)
  a.client.start()
  await until(()=>a.sessions.length && b.sessions.length)
  return {a,b,sockets}
}

test('real sockets reconnect after transport loss without duplicate play or leaked authority',async t=>{
  const game=fixture()
  const inputs:{id:number;cmd:Input}[]=[]
  game.view=team=>({...game.world,units:game.world.units.filter(u=>u.team===team)})
  game.input=(id,cmd)=>inputs.push({id,cmd})
  const {a,b,sockets}=await players(t,createHost('.',()=>game,new Set()))
  const session=a.sessions[0]
  const start=session.frame.units[0].x
  session.input({move:{x:1,z:0},action:{type:'lock',target:b.sessions[0].id}})
  session.advance(.03)
  assert(session.frame.units[0].x>start)
  assert.equal(game.world.units[0].x,start)
  await until(()=>inputs.length)
  assert.deepEqual(inputs,[{id:session.id,cmd:{move:{x:1,z:0}}}])
  session.input({move:{x:0,z:0}})
  await until(()=>inputs.length>1 && session.frame.tick>=2)
  session.advance(.1)
  assert(Math.abs(session.frame.units[0].x-start)<.05)
  const before=session.frame.tick
  const key=a.key
  sockets[0].destroy()
  await until(()=>game.world.units[0].bot && a.statuses.includes('retrying'))
  assert.equal(session.disconnected,false)
  await until(()=>b.room?.host===b.key && b.room.members[0].connected===false)
  await until(()=>a.statuses.at(-1)==='open' && !game.world.units[0].bot && session.frame.tick>before)
  assert.equal(a.sessions.length,1)
  assert.equal(a.sessions[0],session)
  assert.equal(a.key,key)
  assert.equal(a.room?.host,b.key)
  session.dispose()
  assert.equal(session.disconnected,true)
  await until(()=>game.world.units[0].bot)
  assert.deepEqual(a.errors,[])
  assert.deepEqual(b.errors,[])
})

test('authoritative duel over loopback filters enemies, reconciles movement and applies purchases',async t=>{
  const {createGameServer}=await import('../server/index.ts')
  const {a,b}=await players(t,createGameServer())
  const blue=a.sessions[0],red=b.sessions[0]
  assert.notEqual(blue.id,red.id)
  const me=()=>blue.frame.units.find(u=>u.id===blue.id)!
  for (const [self,other] of [[blue,red],[red,blue]]) {
    assert.equal(self.frame.units.some(u=>u.id===other.id),false)
    assert.equal(self.frame.roster.find(u=>u.id===other.id)?.x,-1)
  }
  const start=me().x, tick=blue.frame.tick
  blue.input({move:{x:1,z:0}})
  blue.advance(.03)
  assert(me().x>start)
  assert.equal(blue.frame.tick,tick)
  blue.input({action:{type:'buy',item:'knife'}})
  await until(()=>blue.frame.tick>=tick+6 && me().items.includes('knife'))
  blue.input({move:{x:0,z:0}})
  blue.advance(.1)
  assert(me().x>start+.3)
  assert.equal(red.frame.roster.find(u=>u.id===blue.id)?.x,-1)
  assert.deepEqual(a.errors,[])
  assert.deepEqual(b.errors,[])
})

test('a terminated match detaches both sessions so the arena can return to the menu',async t=>{
  const game=fixture()
  const {a,b}=await players(t,createHost('.',()=>game,new Set()))
  const logged=t.mock.method(console,'error',()=>{})
  game.step=()=>{throw Error('simulated terminal engine failure')}
  await until(()=>a.errors.includes('offline')&&b.errors.includes('offline'))
  assert.equal(logged.mock.callCount(),1)
  assert(a.sessions[0].disconnected && b.sessions[0].disconnected)
  assert(!a.statuses.includes('retrying'))
})

test('a live setting changed during transport loss converges privately on reconnect',async t=>{
  const {Game}=await import('../src/sim/game.ts')
  const {boosted}=await import('../src/sim/boost.ts')
  let game!:InstanceType<typeof Game>
  const {a,b,sockets}=await players(t,createHost('.',options=>(game=new Game(options)),new Set()))
  const session=a.sessions[0]
  const self=game.get(session.id)!
  const other=game.get(b.sessions[0].id)!
  session.setBoost!(true)
  await until(()=>boosted(self))
  assert(!boosted(other))
  sockets[0].destroy()
  await until(()=>self.bot && a.statuses.at(-1)==='retrying')
  assert(!boosted(self))
  session.setBoost!(false)
  await until(()=>a.statuses.at(-1)==='open' && !self.bot && !boosted(self))
  assert.equal(a.sessions[0],session)
  assert.equal(a.sessions.length,1)
  assert(!boosted(other))
  assert.doesNotMatch(JSON.stringify(b.sessions[0].frame),/boost|is-armed/i)
  assert.deepEqual(a.errors,[])
  assert.deepEqual(b.errors,[])
})
