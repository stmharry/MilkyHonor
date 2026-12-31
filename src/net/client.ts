import {externalRoom, roomTicket} from './room-auth.ts'
import {routedSocket} from '../ui/lobby/address.ts'
import type {HeroId, Mode, PickConfig} from '../sim/types.ts'
import type {CheckBuild} from '../build.ts'
import type {PartyRules, Room, RoomClient, RoomEvents, RoomRoute} from './api.ts'
import type {QueueCommand} from './queue-types.ts'
import {encodeCommand, decodeReply, type Command, type Reply} from './protocol.ts'
import {watchForeground} from './foreground.ts'
import {OnlineSession} from './session.ts'
import {RoundChannel, type TeamUpdate, type HonorsUpdate} from './team-play.ts'

const pingPeriod=2000

function address(input:string) {
  const value=input.trim()
  const page=globalThis.location
  const secure=page?.protocol==='https:' || page?.hostname.endsWith('.github.io')
  const scheme=secure ? 'wss:' : 'ws:'
  if (/[\s\\?#@]/.test(value)) throw new Error('Invalid server')
  const url=new URL(value.includes('://') ? value :
    scheme+'//'+(value && !value.startsWith('/') ? value : (page?.host ?? '')+value))
  if (!/^wss?:$/.test(url.protocol) || (secure && url.protocol!=='wss:')) throw new Error('Invalid protocol')
  if (url.pathname==='/') url.pathname='/ws'
  return url.href
}

export class Client implements RoomClient {
  private events:RoomEvents
  private socket?:WebSocket
  private connection=0
  private url=''
  private timer?:ReturnType<typeof setTimeout>
  private seat?:{code:string; token:string}
  private name=''
  private session?:OnlineSession
  private channel?:RoundChannel
  private round = 1
  private initial?:TeamUpdate | HonorsUpdate
  private party?:'settled'|'taken'|'rematching'
  private pingTimer?:ReturnType<typeof setTimeout>
  private foreground?:ReturnType<typeof watchForeground>
  private nonce=0
  private pingNonce=0
  private pingAt?:number
  private retry=0
  private retryUntil=0
  private disposed=false
  private waiting=false
  private resuming=false
  private offeredRound?:number
  private matchId?:string
  private resultKey?:string
  private lineup?:Room['members']

  constructor(events:RoomEvents, private readonly checkBuild?:CheckBuild) { this.events=events }

  // The lobby can adopt the socket during the very room event that offers warmup.
  private get warmup() { return this.events.waitForScene ? this.offeredRound : undefined }

  connect(url:string,route?:RoomRoute) {
    if (this.disposed) return
    this.shutdown()
    this.url=address(url)
    this.events.status('connecting')
    this.open(route)
  }

  private open(route?:RoomRoute) {
    if (this.disposed) return
    const generation=++this.connection
    const ticket=roomTicket(this.url)
    if (!ticket) return this.connectSocket(route)
    void ticket.then(protocols=>{
      if (this.connection===generation && !this.disposed) this.connectSocket(route,protocols)
    },()=>{
      if (this.connection===generation) this.lost()
    })
  }

  private connectSocket(route?:RoomRoute,protocols?:string[]) {
    let ws:WebSocket
    let target:string
    try {
      target=routedSocket(this.url,this.seat ? {room:this.seat.code} : route)
      ws=protocols ? new WebSocket(target,protocols) : new WebSocket(target)
    }
    catch { this.lost(); return }
    const queueSocket=route==='queue' && target!==this.url
    this.socket=ws
    ws.binaryType='arraybuffer'
    const stalled=()=>{
      if (this.socket!==ws) return
      this.stopSocket()
      this.lost()
    }
    const watchdog=(ms:number)=>{
      clearTimeout(this.timer)
      this.timer=setTimeout(stalled,ms)
    }
    let lastProbe=-Infinity
    this.foreground=watchForeground(ws,()=>{
      // A queue has no seat to ping or resume. Never replay its ready/join.
      if (this.retry || (!this.seat && !this.waiting)) return
      watchdog(this.warmup && this.session?.frame.tick===0 ? 45_000 : 25_000)
      if (!this.seat) return 'heartbeat'
      // Reserve half the host's one probe per second for regular RTT samples.
      const now=performance.now()
      if (ws.bufferedAmount || now-lastProbe<pingPeriod)
        return this.session?.frame.tick && !this.party ? 'stream' : 'heartbeat'
      lastProbe=now
      const nonce=++this.nonce
      this.send({type:'ping',nonce})
      return nonce
    },stalled)
    watchdog(8000)
    ws.onopen=()=>{
      if (this.socket!==ws) return
      this.checkBuild?.('open')
      if (this.seat) {
        this.send({type:'resume',...this.seat})
      } else {
        watchdog(25000)
        this.events.status('open')
      }
    }
    ws.onmessage=e=>{
      if (this.socket!==ws) return
      // Sample delivery before decoding. Batched packets can share a render frame.
      const receivedAtMs=performance.now()
      watchdog(this.warmup && this.session?.frame.tick===0 ? 45_000 : 25_000)
      let reply:Reply
      try { reply=decodeReply(e.data) }
      catch { ws.close(4002); return }
      this.foreground?.received(reply)
      if (queueSocket && reply.type==='room') {
        // The queue peer only delivers a seat. Adopt the fresh room and its
        // opening frame together on the direct socket, without leaving the seat.
        if (!this.waiting || reply.token===undefined) return
        if (!reply.room.queue || typeof reply.token!=='string' || !/^[\w-]{32}$/.test(reply.token)) {
          ws.close(4002)
          return
        }
        this.seat={code:reply.room.code,token:reply.token}
        this.stopSocket()
        this.open()
        return
      }
      this.receive(reply,receivedAtMs)
    }
    ws.onclose=e=>{
      if (this.socket!==ws) return
      this.foreground?.dispose()
      this.foreground=undefined
      this.socket=undefined
      clearTimeout(this.timer)
      if (e.code===4001) this.seat=undefined
      this.lost()
    }
  }

  private lost() {
    if (this.disposed) return
    this.stopPing()
    if (this.seat && !this.retry) this.retryUntil=performance.now()+(this.session ? 85_000 : 18_000)
    if (!this.seat || performance.now()>=this.retryUntil) {
      this.shutdown()
      this.events.status('closed')
      return
    }
    this.session?.beginReconnect()
    this.timer=setTimeout(()=>this.open(),Math.min(4000,300*2**this.retry++)+Math.random()*150)
    this.events.status('retrying')
  }

  private receive(reply:Reply,receivedAtMs:number) {
    switch (reply.type) {
      case 'kicked':
        if (this.seat && !this.session) {
          this.seat=undefined
          this.shutdown()
          this.events.kicked?.()
        }
        return
      case 'nudge':
        if (this.seat && !this.session) this.events.nudge?.()
        return
      case 'team': case 'honors':
        if (!this.seat || this.party==='taken' || this.party==='rematching') return
        if (this.channel) this.channel.update(reply)
        else if (this.round===reply.round) this.initial=reply
        return
      case 'hello': this.checkBuild?.('hello'); return
      case 'alive': return
      case 'queue:party': case 'queue:status': case 'queue:found': case 'queue:error': case 'queue:cancelled':
        this.events.queue?.(reply)
        return
      case 'pong': {
        if (!this.session || this.pingAt===undefined || reply.nonce!==this.pingNonce) return
        const elapsed=receivedAtMs-this.pingAt
        this.pingAt=undefined
        this.session.rttMs=elapsed>=0 && elapsed<pingPeriod ? elapsed : undefined
        return
      }
      case 'error':
        if (reply.code==='version') this.checkBuild?.('version')
        if (reply.code==='expired' || reply.code==='version' || reply.code==='offline' || this.retry) this.shutdown()
        this.events.error(reply.code)
        return
      case 'room': {
        if (!this.waiting && !this.seat) return
        // A group announcement can precede our own seat token. Keep waiting until we can resume.
        if (reply.room.queue && !this.seat && !reply.token) return
        this.checkBuild?.('room')
        this.waiting=false
        this.offeredRound=reply.warmup===true ? reply.room.round : undefined
        this.matchId ??= reply.room.matchId
        this.resultKey=reply.room.resultKey
        this.lineup=!this.session && reply.room.phase==='match' ? reply.room.members : undefined
        if (reply.token) this.seat={code:reply.room.code,token:reply.token}
        const member=Array.isArray(reply.room.members) ? reply.room.members.find(m=>m?.key===reply.key) : undefined
        if (!this.session) this.round=(reply.room.round ?? 1)-(member?.pending ? 1 : 0)
        if (member) this.name=member.name
        const resumed=!!this.retry
        if (resumed) {
          this.resuming=!!this.session && !this.party
          this.retry=0
          this.events.status('open')
        }
        if (this.party) {
          // Results keep their terminal snapshot, so no new baseline will
          // clear the reconnect flag. Re-enable honors on seat confirmation.
          if (resumed && this.party==='settled' && this.session) this.session.reconnecting=false
          if (this.party!=='rematching') return
          // A resume can report either side of a lost rematch acknowledgement.
          // Wait for our own seat to return before accepting another baseline.
          if (reply.room.phase==='finished' || member?.pending) {
            if (resumed) this.send({type:'rematch'})
            return
          }
          this.party=undefined
        }
        this.events.room(reply.room,reply.key)
        return
      }
      case 'frame': {
        if (!this.seat || this.party) return
        if ((this.session && this.session.id!==reply.id) ||
          !reply.frame.units.some(u=>u.kind==='hero' && u.id===reply.id)) {
          this.socket?.close(4002)
          return
        }
        const first=!this.session
        if (this.session) {
          try { this.session.receive(reply.frame,reply.ack,receivedAtMs) }
          catch { this.socket?.close(4002); return }
          this.session.reconnecting=false
          if (this.resuming && reply.frame.winner===null) this.session.resume(receivedAtMs)
        } else {
          this.session=new OnlineSession(reply.id,reply.frame,(input,seq)=>{
            if (!this.retry && !this.session?.reconnecting) this.send({type:'input',input,seq})
          },()=>this.dispose(),reply.ack,this.matchId ? undefined : (enabled)=>{
            if (!this.retry) this.send({type:'boost',enabled})
          },receivedAtMs)
          this.session.externalRoom=externalRoom(this.url)
          if (this.lineup) {
            const levels=new Map<number,import('../career.ts').MasteryLevel>()
            for (const u of reply.frame.roster) {
              const seat=this.lineup.find(m=>m.team===u.team && m.lane===u.lane && m.hero===u.hero)
              if (seat?.mastery) levels.set(u.id,seat.mastery)
            }
            this.session.mastery=levels
            this.lineup=undefined
          }
          if (!this.session.externalRoom) this.session.resultKey=this.resultKey
          const current=this.session
          this.channel=new RoundChannel(current,this.round,cmd=>{
            if (this.session===current && !this.retry) this.send(cmd)
          })
          current.teamPlay=this.channel
          current.honors=this.channel
          if (this.initial) this.channel.update(this.initial)
          this.initial=undefined
          const round=this.warmup
          if (round && reply.frame.tick===0) this.session.syncOpening(()=>{
            if (!this.retry) this.send({type:'loaded',round})
          })
        }
        this.resuming=false
        this.roundState(this.session)
        if (first) this.events.play(this.session)
        return
      }
      case 'delta':
        if (!this.session || this.party) return
        try {
          this.session.patch(reply.delta,reply.ack,receivedAtMs)
          this.roundState(this.session)
        }
        catch { this.socket?.close(4002) } // reconnect requests a fresh baseline
        return
    }
  }

  private roundState(session:OnlineSession) {
    const {winner,mode}=session.frame
    if (winner===null) {
      if (this.pingTimer===undefined) this.ping()
      return
    }
    this.stopPing()
    if (winner!==0 && winner!==1) return
    this.party='settled'
    if (this.matchId) return
    session.takeParty=()=>{
      if (this.session!==session || !this.seat || this.party!=='settled') return
      session.detach()
      this.session=undefined
      this.channel=undefined
      this.party='taken'
      return {client:this,url:this.url,code:this.seat.code,name:this.name,mode}
    }
  }

  queue(command:QueueCommand) {
    // A retry can reopen the direct socket before matchmaking hands it to the lobby.
    if (this.seat) return
    this.waiting=true
    this.send(command)
  }

  adopt(events:RoomEvents,room:Room,key:string) {
    if (!this.seat || this.seat.code!==room.code || !this.matchId || room.matchId!==this.matchId ||
        this.session || this.party) return
    this.events=events
    events.status('open')
    events.room(room,key)
  }

  rematch(events:RoomEvents) {
    if (!this.seat || this.party!=='taken') return
    this.events=events
    this.party='rematching'
    if (this.retry || this.socket?.readyState!==WebSocket.OPEN) {
      events.status('retrying')
      return
    }
    events.status('open')
    this.send({type:'rematch'})
  }

  private ping() {
    if (!this.session) return
    if (this.pingAt!==undefined) this.session.rttMs=undefined
    this.pingAt=undefined
    this.pingTimer=setTimeout(()=>this.ping(),pingPeriod)
    // Never queue probes behind input or close a congested socket for a sample.
    if (this.socket?.readyState!==WebSocket.OPEN || this.socket.bufferedAmount) {
      this.session.rttMs=undefined
      return
    }
    this.pingAt=performance.now()
    this.pingNonce=++this.nonce
    this.send({type:'ping',nonce:this.pingNonce})
  }

  private stopPing() {
    clearTimeout(this.pingTimer)
    this.pingTimer=undefined
    this.pingAt=undefined
    if (this.session) this.session.rttMs=undefined
  }

  private send(command:Command) {
    const ws=this.socket
    if (ws?.readyState!==WebSocket.OPEN || this.disposed) return
    if (ws.bufferedAmount>64*1024) { ws.close(4003); return }
    ws.send(encodeCommand(command))
    if (command.type==='input') this.session?.inputSent(command.seq,performance.now())
  }

  create(mode:Mode,pick:PickConfig,difficulty:PartyRules['difficulty']='normal') {
    this.waiting=true
    this.send({type:'create',mode,pick,difficulty})
  }
  battlefield(mode:Mode) { this.send({type:'battlefield',mode}) }
  join(code:string,pick:PickConfig) { this.waiting=true; this.send({type:'join',code,pick}) }
  pick(pick:PickConfig) { this.send({type:'pick',pick}) }
  aram(current:HeroId,hero?:HeroId) { this.send({type:'aram',current,hero}) }
  ban(hero:HeroId) { this.send({type:'ban',hero}) }
  configure(rules:PartyRules) { this.send({type:'rules',rules}) }
  choose(turn:number,hero:HeroId,pick?:PickConfig) { this.send({type:'draft',turn,hero,pick}) }
  swap() { this.send({type:'swap'}) }
  host(type:'kick'|'transfer'|'shuffle'|'nudge',key?:string) {
    if (type==='kick' || type==='transfer') {
      if (key) this.send({type,key})
    } else this.send({type})
  }
  ready(ready:boolean) { this.send({type:'ready',ready,warmup:this.warmup ? true : undefined}) }
  start() { this.send({type:'start',warmup:this.warmup ? true : undefined}) }

  leave() {
    this.foreground?.cancel()
    if (this.seat || this.waiting) this.send({type:'leave'})
    this.stopPing()
    if (this.retry || (this.seat && this.waiting)) this.stopSocket()
    this.waiting=false
    this.offeredRound=undefined
    this.matchId=undefined
    this.lineup=undefined
    this.resultKey=undefined
    this.channel=undefined
    this.initial=undefined
    this.resuming=false
    this.party=undefined
    this.name=''
    this.seat=undefined
    this.session?.detach()
    this.session=undefined
    this.retry=0
  }

  private stopSocket() {
    this.foreground?.dispose()
    this.foreground=undefined
    this.connection++
    clearTimeout(this.timer)
    const old=this.socket
    this.socket=undefined
    if (old) {
      old.onmessage=old.onclose=old.onopen=null
      old.close()
    }
  }

  private shutdown() {
    this.leave()
    this.stopSocket()
  }

  dispose() {
    if (this.disposed) return
    this.shutdown()
    this.disposed=true
  }
}
