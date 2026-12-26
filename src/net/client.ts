import type {HeroId, Mode, PickConfig} from '../sim/types.ts'
import type {RoomClient, RoomEvents} from './api.ts'
import {VERSION, decodeReply, type Command, type Reply} from './protocol.ts'
import {OnlineSession} from './session.ts'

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
  private url=''
  private timer?:ReturnType<typeof setTimeout>
  private seat?:{code:string; token:string}
  private session?:OnlineSession
  private retry=0
  private retryUntil=0
  private disposed=false
  private waiting=false
  private resuming=false

  constructor(events:RoomEvents) { this.events=events }

  connect(url:string) {
    if (this.disposed) return
    this.shutdown()
    this.url=address(url)
    this.events.status('connecting')
    this.open()
  }

  private open() {
    if (this.disposed) return
    let ws:WebSocket
    try { ws=new WebSocket(this.url) }
    catch { this.lost(); return }
    this.socket=ws
    const watchdog=(ms:number)=>{
      clearTimeout(this.timer)
      this.timer=setTimeout(()=>{
        if (this.socket===ws) {
          this.stopSocket()
          this.lost()
        }
      },ms)
    }
    watchdog(8000)
    ws.onopen=()=>{
      if (this.socket!==ws) return
      if (this.seat) {
        this.send({type:'resume',...this.seat})
      } else {
        watchdog(25000)
        this.events.status('open')
      }
    }
    ws.onmessage=e=>{
      if (this.socket!==ws) return
      watchdog(25000)
      let reply:Reply
      try { reply=decodeReply(e.data) }
      catch { ws.close(4002); return }
      this.receive(reply)
    }
    ws.onclose=e=>{
      if (this.socket!==ws) return
      this.socket=undefined
      clearTimeout(this.timer)
      if (e.code===4001) this.seat=undefined
      this.lost()
    }
  }

  private lost() {
    if (this.disposed) return
    if (this.seat && !this.retry) this.retryUntil=performance.now()+(this.session ? 85_000 : 18_000)
    if (!this.seat || performance.now()>=this.retryUntil || (this.session && this.session.frame.winner!==null)) {
      this.shutdown()
      this.events.status('closed')
      return
    }
    this.timer=setTimeout(()=>this.open(),Math.min(4000,300*2**this.retry++)+Math.random()*150)
    this.events.status('retrying')
  }

  private receive(reply:Reply) {
    switch (reply.type) {
      case 'alive': return
      case 'error':
        if (reply.code==='expired' || reply.code==='version' || reply.code==='offline' || this.retry) this.shutdown()
        this.events.error(reply.code)
        return
      case 'room':
        if (!this.waiting && !this.seat) return
        this.waiting=false
        if (reply.token) this.seat={code:reply.room.code,token:reply.token}
        if (this.retry) {
          this.resuming=true
          this.retry=0
          this.events.status('open')
        }
        this.events.room(reply.room,reply.key)
        return
      case 'frame': {
        if (!this.seat) return
        if (this.session) {
          this.session.receive(reply.frame,reply.ack)
          if (this.resuming) this.session.resume()
        } else {
          this.session=new OnlineSession(reply.id,reply.frame,(input,seq)=>{
            if (!this.retry) this.send({type:'input',input,seq})
          },()=>this.dispose(),reply.ack)
          this.events.play(this.session)
        }
        this.resuming=false
        return
      }
      case 'delta':
        try { this.session?.patch(reply.delta,reply.ack) }
        catch { this.socket?.close(4002) } // reconnect requests a fresh baseline
        return
    }
  }

  private send(command:Command) {
    const ws=this.socket
    if (ws?.readyState!==WebSocket.OPEN || this.disposed) return
    if (ws.bufferedAmount>64*1024) { ws.close(4003); return }
    ws.send(JSON.stringify({...command,v:VERSION}))
  }

  create(mode:Mode,pick:PickConfig) { this.waiting=true; this.send({type:'create',mode,pick}) }
  join(code:string,pick:PickConfig) { this.waiting=true; this.send({type:'join',code,pick}) }
  pick(pick:PickConfig) { this.send({type:'pick',pick}) }
  ban(hero:HeroId) { this.send({type:'ban',hero}) }
  ready(ready:boolean) { this.send({type:'ready',ready}) }
  start() { this.send({type:'start'}) }

  leave() {
    if (this.seat || this.waiting) this.send({type:'leave'})
    this.waiting=false
    this.resuming=false
    this.seat=undefined
    this.session?.detach()
    this.session=undefined
    if (this.retry) this.stopSocket()
    this.retry=0
  }

  private stopSocket() {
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
