import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,rm,writeFile,symlink,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {WebSocket} from 'ws'
import {createHost,allowedOrigin} from '../server/http.ts'
import {Rooms, type Peer} from '../server/rooms.ts'
import {VERSION, decodeReply, encodeCommand, type Reply} from '../src/net/protocol.ts'
import type {PickConfig} from '../src/sim/types.ts'

const pick:PickConfig={name:'豆花',team:0,hero:'frog',lane:'mid',spell:'flash',runes:['force','force','guard'],build:['cup']}
const noMatch=():never=>{throw Error('Unexpected match')}

async function listen(t:TestContext,dist='.') {
  const host=createHost(dist,noMatch,new Set(['cup']))
  t.after(()=>host.close())
  host.server.listen(0,'127.0.0.1')
  await once(host.server,'listening')
  const address=host.server.address()
  assert(address && typeof address!=='string')
  return '127.0.0.1:'+address.port
}

async function connect(host:string,origin?:string) {
  const ws=new WebSocket('ws://'+host+'/ws',{origin})
  const queue:Reply[]=[]
  ws.on('message',(data:Buffer,isBinary)=>queue.push(decodeReply(isBinary ? data : data.toString())))
  await once(ws,'open')
  async function next<T extends Reply['type']>(type:T) {
    if (!queue.length) await once(ws,'message',{signal:AbortSignal.timeout(2500)})
    const reply=queue.shift()
    assert.equal(reply?.type,type)
    return reply as Extract<Reply,{type:T}>
  }
  return {
    ws,next,
    send:(type:string,args:object={})=>ws.send(JSON.stringify({v:VERSION,type,...args})),
    async error(code:string) { assert.equal((await next('error')).code,code) },
  }
}

test('LAN discovery and health reflect the served build without caching HTML or exposing the inventory', async t=>{
  const dist=await mkdtemp(join(tmpdir(),'milky-identity-'))
  t.after(()=>rm(dist,{recursive:true,force:true}))
  await writeFile(join(dist,'index.html'),'Home')
  await writeFile(join(dist,'play.html'),'Home')
  const url='http://'+await listen(t,dist)
  for(const fingerprint of ['1'.repeat(20),'2'.repeat(20)]) {
    await writeFile(join(dist,'build.json'),JSON.stringify({version:'1.4.1',fingerprint,assets:['fixture']}))
    for(const path of ['/health','/lan']) {
      const res=await fetch(url+path)
      assert.equal(res.headers.get('cache-control'),'no-store')
      const reply=await res.json()
      assert.equal(reply.buildVersion,'1.4.1')
      assert.equal(reply.buildFingerprint,fingerprint)
      assert(!('assets' in reply))
    }
  }
  for(const path of ['/?room=1234','/index.html','/play.html?spectate=1']) {
    const res=await fetch(url+path)
    assert.equal(res.headers.get('cache-control'),'no-cache')
    assert.equal(await res.text(),'Home')
  }
  assert.equal((await fetch(url+'/build.json?check=1')).headers.get('cache-control'),'no-store')
  await writeFile(join(dist,'build.json'),'{')
  assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true})
  await writeFile(join(dist,'version.json'),JSON.stringify({version:'1.8.0',fingerprint:'3'.repeat(20)}))
  assert.equal((await (await fetch(url+'/lan')).json()).buildVersion,'1.8.0')
  const marker=await fetch(url+'/version.json?check=2',{headers:{'If-None-Match':'*'}})
  assert.equal(marker.headers.get('cache-control'),'no-store')
  assert.equal(marker.status,200)
})

test('LAN serves binary showcase models only at lowercase hero paths',async t=>{
  const dist=await mkdtemp(join(tmpdir(),'milky-models-'))
  t.after(()=>rm(dist,{recursive:true,force:true}))
  await mkdir(join(dist,'models/showcase'),{recursive:true})
  const bytes=Buffer.from([0x67,0x6c,0x54,0x46,0,0xff])
  const path='models/showcase/mai.glb'
  await writeFile(join(dist,path),bytes)
  const url='http://'+await listen(t,dist)+'/'
  const res=await fetch(url+path+'?release=fixture')
  assert.equal(res.status,200)
  assert.equal(res.headers.get('content-type'),'model/gltf-binary')
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes)
  for(const other of ['mai.glb','models/mai.glb','models/showcase/Mai.glb','models/showcase/mai-2.glb']) {
    await writeFile(join(dist,other),bytes)
    assert.equal((await fetch(url+other)).status,404,other)
  }
})

test('static site, health, allowed methods, malformed paths and symlink escapes',async t=>{
  const scratch=await mkdtemp(join(tmpdir(),'milky-static-'))
  t.after(()=>rm(scratch,{recursive:true,force:true}))
  const dist=join(scratch,'dist')
  await mkdir(dist)
  await writeFile(join(dist,'index.html'),'Hello')
  await writeFile(join(dist,'.secret.js'),'hidden')
  await writeFile(join(scratch,'outside.js'),'secret')
  await symlink(join(scratch,'outside.js'),join(dist,'escape.js'))
  const url='http://'+await listen(t,dist)
  assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true})
  const index=await fetch(url+'/?room=1234')
  assert.match(index.headers.get('content-type')!,/text\/html/)
  assert.equal(index.headers.get('x-content-type-options'),'nosniff')
  assert.equal(await index.text(),'Hello')
  const tag=index.headers.get('etag')!
  assert.match(tag,/^W\//)
  const cached=await fetch(url+'/',{headers:{'If-None-Match':'"other", '+tag}})
  assert.equal(cached.status,304)
  assert.equal(await cached.text(),'')
  const weak=await fetch(url+'/',{headers:{Range:'bytes=1-2','If-Range':tag}})
  assert.equal(weak.status,200)
  assert.equal(await weak.text(),'Hello')
  const partial=await fetch(url+'/',{headers:{Range:'bytes=1-2'}})
  assert.equal(partial.status,206)
  assert.equal(partial.headers.get('content-range'),'bytes 1-2/5')
  assert.equal(await partial.text(),'el')
  assert.equal((await fetch(url+'/',{headers:{Range:'bytes=9-'}})).status,416)
  const head=await fetch(url+'/index.html',{method:'HEAD'})
  assert.equal(head.headers.get('content-length'),'5')
  assert.equal(await head.text(),'')
  assert.equal((await fetch(url+'/',{method:'POST'})).status,405)
  for(const path of ['/escape.js','/..%2foutside.js','/.secret.js','//outside.js','/foo%5c.js','/foo%00.js','/unknown']) {
    assert.equal((await fetch(url+path)).status,404,path)
  }
  assert.equal((await fetch(url+'/%zz')).status,400)
})

test('WebSocket allowlist matches exact Pages hosts, LAN and HTTPS reverse proxy',async t=>{
  assert(allowedOrigin('https://lan.example.ts.net','lan.example.ts.net'))
  assert(allowedOrigin('http://192.168.1.100:7865','192.168.1.100:7865'))
  assert(allowedOrigin('http://[::1]:7865','[::1]:7865'))
  assert(allowedOrigin('http://milky-laptop.local:7865','milky-laptop.local:7865'))
  assert(!allowedOrigin('https://unrelated.invalid','unrelated.invalid'))
  assert(!allowedOrigin('https://www.stmharry.io','unrelated.invalid'))
  assert(!allowedOrigin(undefined,'wrong/path'))
  const old = process.env.MILKY_HOSTS
  try {
    process.env.MILKY_HOSTS = 'milk.example.org, other.example.org'
    assert(allowedOrigin('https://milk.example.org','milk.example.org'))
    assert(!allowedOrigin('https://alias.milk.example.org','alias.milk.example.org'))
    const hostName = 'arena.example.org'
    assert(!allowedOrigin('https://'+hostName,hostName))
    process.env.MILKY_HOSTS = hostName
    assert(allowedOrigin(undefined,hostName)) // health check
    assert(allowedOrigin('https://'+hostName,hostName))
    assert(allowedOrigin('https://www.stmharry.io',hostName))
    assert(!allowedOrigin('https://alias.'+hostName,hostName))
    assert(!allowedOrigin('https://'+hostName,hostName+'.invalid'))
  } finally {
    if (old === undefined) delete process.env.MILKY_HOSTS
    else process.env.MILKY_HOSTS = old
  }
  assert(!allowedOrigin('https://www.stmharry.io.evil.invalid','lan.example.ts.net'))
  assert(!allowedOrigin('null','localhost:7865'))
  const host=await listen(t)
  for(const origin of ['https://www.stmharry.io','https://stmharry.github.io','http://'+host]) {
    const {ws}=await connect(host,origin)
    assert.equal(ws.extensions,'')
    ws.close()
  }
  await assert.rejects(connect(host,'https://untrusted.invalid'),/403/)
})

test('JSON validation denies client authority, malformed loadouts and flood traffic',async t=>{
  const host=await listen(t)
  const a=await connect(host)
  a.ws.send('{')
  await a.error('invalid')
  a.send('start',{v:0})
  await a.error('version')
  for (const bad of [{name:' '},{name:'<script>'},{runes:['guard','guard','force','speed']},
    {build:['constructor']},{bot:true},{lane:'bottom'}]) {
    a.send('create',{mode:'classic',pick:{...pick,...bad}})
    await a.error('invalid')
  }
  const b=await connect(host)
  const text=await connect(host)
  text.send('input',{seq:1,input:{move:{x:1,z:0}}})
  await text.error('invalid')
  for (const input of [{move:{x:2,z:0}},{go:{x:0,z:'0'}},{winner:1},{action:{type:'skill',slot:3}},
    {action:{type:'buy',item:'__proto__'}},{action:{type:'attack',damage:9999}},{action:{type:'sell',index:-1}}]) {
    b.send('input',{seq:1,input})
    await b.error('invalid')
  }
  b.send('create',{mode:'duel',pick,seed:1})
  await b.error('invalid')
  const c=await connect(host)
  for (let n=0;n<17;n++) c.send('ready',{ready:true})
  for (let n=0;n<17;n++) {
    const reply=await c.next('error')
    if(reply.code==='rate') return
    assert.equal(reply.code,'expired')
  }
  assert.fail('expected rate limit')
})

test('well-formed stale ARAM swaps are rejected without disconnecting the player', async t => {
  const a = await connect(await listen(t))
  a.send('create', { mode: 'aram', pick })
  await a.next('room')
  a.send('start')
  const { room } = await a.next('room')
  assert(room.aram)
  const stale = room.members[0].hero === 'egg' ? 'frog' : 'egg'
  for (let i = 0; i < 9; i++) {
    a.send('aram', { current: stale })
    await a.error('invalid')
  }
  a.ws.send(encodeCommand({ type: 'ping', nonce: 42 }))
  assert.equal((await a.next('pong')).nonce, 42)
})

test('the malformed-message limit recovers over time but still disconnects a sustained burst', async t => {
  let now = 100
  t.mock.method(performance, 'now', () => now)
  const a = await connect(await listen(t))
  for (let i = 0; i < 10; i++) {
    if (i === 8) now += 2000
    a.ws.send('{')
    await a.error('invalid')
  }
  const closed = once(a.ws, 'close', { signal: AbortSignal.timeout(2500) })
  a.ws.send('{')
  await closed
})

test('lobby seats, bans, private credentials, host migration, resume and explicit leave',async t=>{
  const host=await listen(t)
  const a=await connect(host), b=await connect(host), c=await connect(host)
  a.send('create',{mode:'duel',pick:{...pick,lane:'farm'}})
  const owner=await a.next('room')
  const {code}=owner.room
  assert.match(code,/^\d{4}$/)
  assert.equal(owner.room.members[0].lane,'mid')
  assert(owner.token)
  b.send('join',{code,pick})
  const guest=await b.next('room')
  assert(guest.token)
  assert(!JSON.stringify(guest).includes(owner.token))
  assert.deepEqual(guest.room.members[1].build,pick.build)
  assert.equal(guest.room.members[0].build,undefined)
  assert.equal(guest.room.members[0].runes,undefined)
  assert.equal(guest.room.members[1].team,1)
  assert.notEqual(guest.room.members[1].hero,pick.hero)
  const update=await a.next('room')
  assert(!JSON.stringify(update).includes(guest.token))
  c.send('join',{code,pick})
  await c.error('full')
  c.send('resume',{code,token:owner.key.padEnd(32,'x')})
  await c.error('expired')
  b.send('start')
  await b.error('host')
  a.send('start')
  await a.error('not-ready')
  b.send('pick',{pick})
  await b.error('taken')
  a.send('ban',{hero:'cat'})
  await a.next('room')
  assert.deepEqual((await b.next('room')).room.banned,['cat'])
  b.send('pick',{pick:{...pick,hero:'cat',team:1}})
  await b.error('banned')
  a.ws.terminate()
  const migrated=await b.next('room')
  assert.equal(migrated.room.host,guest.key)
  assert.equal(migrated.room.members[0].connected,false)
  c.send('resume',{code,token:owner.token})
  assert.equal((await c.next('room')).key,owner.key)
  assert.equal((await b.next('room')).room.host,guest.key)
  c.send('leave')
  assert.equal((await b.next('room')).room.members.length,1)
  c.send('resume',{code,token:owner.token})
  await c.error('expired')
})

test('disconnected lobby reservations expire and free the room',()=>{
  const rooms=new Rooms(noMatch)
  let response!:Extract<Reply,{type:'room'}>
  const peer:Peer={send:data=>response=decodeReply(data) as typeof response,buffered:()=>0,close:()=>{}}
  rooms.handle(peer,{type:'create',mode:'classic',pick},0)
  const code=response.room.code, token=response.token!
  rooms.disconnect(peer,1000)
  rooms.update(22000)
  assert.equal(rooms.handle(peer,{type:'resume',code,token},22000),'expired')
  assert.equal(rooms.handle(peer,{type:'join',code,pick},22000),'not-found')
})

test('ten classic clients coordinate all lanes and keep bans out of automatic selections',async t=>{
  const host=await listen(t)
  const owner=await connect(host)
  owner.send('create',{mode:'classic',pick})
  const {code}=(await owner.next('room')).room
  for(const hero of ['powder','bean']) {
    owner.send('ban',{hero})
    await owner.next('room')
  }
  owner.send('ban',{hero:'dog'})
  await owner.error('full')
  for(let i=1;i<10;i++) {
    const guest=await connect(host)
    guest.send('join',{code,pick})
    await guest.next('room')
    const {room}=await owner.next('room')
    assert.equal(room.members.length,i+1)
    assert.equal(new Set(room.members.map(m=>m.team+m.lane)).size,i+1)
    assert.equal(new Set(room.members.map(m=>m.hero)).size,i+1)
    assert(room.members.every(m=>!room.banned.includes(m.hero)))
  }
})

test('LAN compresses immutable JS and CSS, preserving Range, HEAD and explicit encoding refusals', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'milky-delivery-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await mkdir(join(dir,'assets'))
  const base='http://'+await listen(t,dir)
  const file='/* 峽谷 */'.repeat(1024)
  for(const extension of ['js','css']) {
    const path='assets/entry-aB_123-z.'+extension
    await writeFile(join(dir,path),file)
    const url=base+'/'+path
    const requests=await Promise.all(['gzip','br, GZip; q=0.8','*'].map(encoding=>
      fetch(url,{headers:{'Accept-Encoding':encoding}})))
    const bytes=requests[0].headers.get('content-length')
    assert(Number(bytes)<file.length)
    for(const res of requests){
      assert.equal(res.headers.get('content-encoding'),'gzip')
      assert.equal(res.headers.get('vary'),'Accept-Encoding')
      assert.equal(await res.text(),file)
    }
    const head=await fetch(url,{method:'HEAD',headers:{'Accept-Encoding':'gzip'}})
    assert.equal(head.headers.get('content-length'),bytes)
    const tag=head.headers.get('etag')!
    assert.equal((await fetch(url,{headers:{'If-None-Match':tag,'Accept-Encoding':'gzip'}})).status,304)
    assert.equal((await fetch(url,{headers:{'If-None-Match':tag,'Accept-Encoding':'identity'}})).status,200)
    assert.equal(await head.text(),'')
    for(const encoding of ['identity','br','*;q=1, gzip;q=0.0','xgzip']){
      const plain=await fetch(url,{headers:{'Accept-Encoding':encoding}})
      assert.equal(plain.headers.get('content-encoding'),null)
      assert.equal(await plain.text(),file)
    }
    const range=await fetch(url,{headers:{Range:'bytes=0-1','Accept-Encoding':'gzip'}})
    assert.equal(range.status,206)
    assert.equal(range.headers.get('content-encoding'),null)
    assert.equal(await range.text(),'/*')
    await writeFile(join(dir,path),file+'changed')
    assert.equal(await (await fetch(url,{headers:{'If-None-Match':tag}})).text(),file+'changed')
  }
})

test('binary gameplay obeys the same version, schema and violation budgets on real WebSockets',async t=>{
  const endpoint=await listen(t)
  const a=await connect(endpoint)
  a.send('create',{mode:'duel',pick})
  await a.next('room')
  const ping=encodeCommand({type:'ping',nonce:32})
  const stale=ping.slice()
  stale[1]=VERSION-1
  a.ws.send(stale)
  await a.error('version')
  for(const malformed of [
    Uint8Array.of(255,VERSION),
    Uint8Array.of(2,VERSION,128,0),
    Uint8Array.of(1,VERSION,1,4,255),
    Uint8Array.of(1,VERSION,1,1,128,0),
    Uint8Array.of(1,VERSION,1,2,0xff,0x7f,0,0),
    ping.subarray(0,2),
    encodeCommand({type:'input',seq:1,input:{action:{type:'buy',item:'knife'}}}),
  ]) {
    a.ws.send(malformed)
    await a.error('invalid')
  }
  a.ws.send(ping)
  assert.equal((await a.next('pong')).nonce,32)
  const b=await connect(endpoint)
  const closed=once(b.ws,'close',{signal:AbortSignal.timeout(2500)})
  for(let i=0;i<10;i++) b.ws.send(Uint8Array.of(1,VERSION,128))
  await closed
  const c=await connect(endpoint)
  const oversized=once(c.ws,'close',{signal:AbortSignal.timeout(2500)})
  c.ws.send(new Uint8Array(4097))
  assert.equal((await oversized)[0],1009)
  const d=await connect(endpoint)
  d.send('create',{mode:'duel',pick})
  await d.next('room')
  for(let i=0;i<3;i++) {
    d.ws.send(ping)
    assert.equal((await d.next('pong')).nonce,32)
  }
  d.ws.send(ping)
  await d.error('rate')
})
