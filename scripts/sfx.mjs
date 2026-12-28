// Exercise the release on a real, offline service worker. Only the final
// laboratory mix uses a test entry, isolated from the production client.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { join } from 'node:path'
import { playTest } from './play-test.mjs'
import { fixture } from './fixture.mjs'
import { tracks } from '../src/view/music.ts'

const bank = JSON.parse(readFileSync('public/audio/sprite-manifest.json', 'utf8'))
const original = readFileSync('public/audio/sfx-sprite.mp3')

function observe() {
  const p = (window.probe = { reads: [], starts: [], decodes: 0 })
  let resume
  const wait = new Promise((resolve) => {
    resume = resolve
  })
  p.resume = resume
  const fetch = window.fetch
  window.fetch = async (...args) => {
    const path = String(args[0])
    if (/(sfx-sprite\.mp3|sprite-manifest\.json)$/.test(path)) p.reads.push(path)
    return fetch.apply(window, args)
  }
  const decode = AudioContext.prototype.decodeAudioData
  AudioContext.prototype.decodeAudioData = function (...args) {
    const sprite = args[0].byteLength === 322272
    const decoded = decode.apply(this, args)
    if (!sprite) return decoded
    p.ctx = this
    p.decodes++
    return decoded.then(async (b) => {
      p.audio = b
      await wait
      return b
    })
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
    if (this.buffer && this.buffer.duration > 0.001 && duration)
      p.starts.push({
        size: this.buffer.duration,
        bank: this.buffer === p.audio,
        when,
        offset,
        duration,
        rate: this.playbackRate.value,
      })
    return start.apply(this, arguments)
  }
}

async function mixBattle({ b, site, watch, out }) {
  // Use the game's code and the browser's actual MP3 decoder, gain automation,
  // stereo panners, limits and source nodes. Offline rendering has no running
  // state until startRendering(), so allow scheduling before the first sample.
  const bundle = await build({
    stdin: {
      contents: `
      import { Hybrid, ceiling } from './src/view/hybrid.ts'
      import { ActionAudio } from './src/view/action-audio.ts'
      import { prefs } from './src/prefs.ts'
      import { battleLevel, duckLevel, trackTrim } from './src/view/music.ts'
      // Render the three stems at the same instant. Keep two channels
      // for the music and measure the independent mono speech and hit.
      window.renderBalance=async (id, loudest)=>{
        const sr=44100
        // Find the highest-energy second in the decoded stereo master
        // in 100 ms steps. A quiet break can hide a crowded chorus.
        function chorus(buffer) {
          const left=buffer.getChannelData(0)
          const right=buffer.getChannelData(1)
          const block=sr/10, ring=new Float64Array(10)
          let total=0, best=0, start=0
          for(let n=0;n+block<=left.length;n+=block) {
            let energy=0
            for(let i=n;i<n+block;i++) energy+=left[i]*left[i]+right[i]*right[i]
            const index=(n/block)%ring.length
            total+=energy-ring[index]
            ring[index]=energy
            if(n+block>=sr && total>best) {
              best=total
              start=(n+block-sr)/sr
            }
          }
          return start
        }
        const ctx=new OfflineAudioContext(4,sr*2,sr)
        const adapter=new Proxy(ctx,{get(target,k){
          if(k==='state')return 'running'
          const v=Reflect.get(target,k,target)
          return typeof v==='function'?v.bind(target):v
        }})
        const merger=ctx.createChannelMerger(4)
        merger.connect(ctx.destination)
        const split=ctx.createChannelSplitter(2)
        split.connect(merger,0,0)
        split.connect(merger,1,1)
        const effects=ctx.createGain()
        effects.gain.value=prefs.effects
        effects.connect(merger,0,3)
        const mix=new Hybrid(adapter,effects,()=>.5)
        if(!await mix.load())throw Error('sprite decode')
        const add=async(url,level,to,channel,offset=()=>0)=>{
          const s=ctx.createBufferSource()
          const g=ctx.createGain()
          g.gain.value=level
          s.buffer=await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())
          s.connect(g)
          g.connect(to,0,channel)
          const at=offset(s.buffer)
          s.start(0,at)
          return {at,gain:g.gain}
        }
        const song=await add('./audio/'+id+'.mp3',prefs.music*battleLevel*trackTrim(id),split,0,loudest?chorus:()=>11)
        song.gain.setTargetAtTime(song.gain.value*duckLevel,0,.012)
        await add('./voices/veil/ultimate.mp3',prefs.effects,merger,2)
        mix.play('crack',{gain:1,priority:1})
        mix.takedown(2,true)
        const audio=await ctx.startRendering()
        const [l,r,v,s]=[0,1,2,3].map(i=>audio.getChannelData(i))
        const db=x=>+(20*Math.log10(x)).toFixed(1)
        const stats=samples=>{
          let peak=0,sum=0
          for(let i=0;i<sr;i++) {
            peak=Math.max(peak,Math.abs(samples[i]))
            sum+=samples[i]*samples[i]
          }
          return {peak:db(peak),rms:db(Math.sqrt(sum/sr))}
        }
        mix.dispose()
        const a=stats(l),b=stats(r)
        return {id,at:song.at,songRms:Math.max(a.rms,b.rms),songPeak:Math.max(a.peak,b.peak),voiceRms:stats(v).rms,fxPeak:stats(s).peak}
      }
      window.renderBattle=async()=>{
        const sr=44100
        const ctx=new OfflineAudioContext(2,sr*2,sr)
        const adapter=new Proxy(ctx,{get(target,k){
          if(k==='state')return 'running'
          const v=Reflect.get(target,k,target)
          return typeof v==='function'?v.bind(target):v
        }})
        const out=ceiling(adapter,ctx.destination,.65,.94)
        const master=ctx.createGain()
        master.connect(out)
        const mix=new Hybrid(adapter,master,()=>.5)
        if(!await mix.load())throw Error('sprite decode')
        const backing=async(url,to,offset)=>{
          const data=await (await fetch(url)).arrayBuffer()
          const s=ctx.createBufferSource()
          s.buffer=await ctx.decodeAudioData(data)
          s.connect(to)
          s.start(0,offset)
        }
        await backing('./audio/milky-rollcall.mp3',out,3)
        await backing('./voices/frog/ultimate.mp3',master,0)
        const heroes=['frog','bean','cat','sigma','powder','rooster','fish','tea','trickster','rabbit']
        const units=heroes.map((hero,i)=>({hero,id:i+1,x:16+i%5,z:16+Math.floor(i/5),team:i<5?0:1,level:12}))
        const frame={time:30,units,events:[]}
        for(const u of units) {
          const target=units[(u.id+4)%10]
          const base={source:u.id,target:target.id,time:frame.time,team:u.team}
          frame.events.push({...base,type:'cast',slot:2,tag:u.hero,x:u.x,z:u.z},
            {...base,type:'hit',x:target.x,z:target.z,amount:379,crit:u.id%2===1},
            {...base,type:'effect',x:target.x,z:target.z,tag:'item-volt'})
        }
        new ActionAudio().update(mix,frame,units[0],frame.events,[],p=>(p.x-18)*.27)
        const fight=mix.voices
        // Fill the player reservation, then exercise the two priority slots.
        for (const k of ['stomp','splash','snip','feather','shell','squeak','tea','plop'])
          mix.play(k,{priority:1})
        mix.takedown(5,true,true)
        const cap=mix.voices
        const extra=mix.play('bark',{priority:2})
        const audio=await ctx.startRendering()
        const left=audio.getChannelData(0),right=audio.getChannelData(1)
        let peak=0,stereo=0,rms=0
        const data=new Int16Array(2*audio.length)
        for(let i=0;i<left.length;i++){
          peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
          stereo+=Math.abs(left[i]-right[i])
          rms+=left[i]*left[i]
          data[2*i]=Math.round(left[i]*32767)
          data[2*i+1]=Math.round(right[i]*32767)
        }
        let pcm=''
        const bytes=new Uint8Array(data.buffer)
        for(let i=0;i<bytes.length;i+=4096) pcm+=String.fromCharCode(...bytes.subarray(i,i+4096))
        mix.dispose()
        return {sr,peak,rms:Math.sqrt(rms/left.length),stereo:stereo/left.length,fight,cap,extra,pcm:btoa(pcm)}
      }`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false,
  })
  const c = await b.newContext({ serviceWorkers: 'block' })
  const p = await c.newPage()
  watch(p)
  try {
    await fixture(p, bundle)
    await p.goto(site)
    const { pcm, ...report } = await p.evaluate(() => window.renderBattle())
    console.log('Max volume • 10 heroes, music and dialogue', report)
    assert(report.fight >= 8 && report.fight <= 14)
    assert.equal(report.cap, 16)
    assert.equal(report.extra, false)
    assert(report.peak > 0.25 && report.peak <= 0.94 && report.stereo > 0.0001 && report.rms > 0.02)
    writeFileSync(join(out, 'full-mix.s16le'), Buffer.from(pcm, 'base64'))
    const rows=[]
    for (const id of tracks)
      for (const loudest of [false, true])
        rows.push(await p.evaluate(([song, peak]) => window.renderBalance(song, peak), [id, loudest]))
    console.log('At 11s then loudest second per track, default levels under Veil, impact and kill, dBFS')
    console.table(rows)
    writeFileSync(join(out, 'stems.json'), JSON.stringify(rows,null,2)+'\n')
    for(const row of rows) {
      assert(Number.isFinite(row.songRms+row.voiceRms+row.fxPeak))
      assert(row.voiceRms-row.songRms>=5, row.id+' masks speech')
      assert(row.fxPeak>=row.songPeak, row.id+' masks attack')
    }
  } finally {
    await c.close()
  }
}

await playTest(
  'sfx',
  async (tools) => {
    const { page, context, ready, tap } = tools
    await page.locator('.release .ready').waitFor({ timeout: 55000 })
    await page.addInitScript(observe)
    await context.setOffline(true)
    await page.reload()
    await ready()
    await page.waitForFunction(() => probe.reads.length >= 2)
    assert.deepEqual(await page.evaluate(() => [probe.reads.length, probe.decodes]), [2, 0])
    await tap('[data-act=settings]')
    await page.waitForFunction(() => probe.audio && probe.ctx.state === 'running')
    await tap('dialog[open] header [data-dismiss]')
    await tap('[data-act=battlefields]')
    await tap('[data-mode=duel]')
    await page.waitForFunction(() => probe.starts.length > 0)
    const metrics = await page.evaluate((bank) => {
      const b = probe.audio
      const r = b.sampleRate,
        x = b.getChannelData(0)
      function peak(a, z) {
        let v = 0
        for (let i = Math.round(a * r); i < Math.round(z * r); i++) v = Math.max(v, Math.abs(x[i]))
        return v
      }
      const threshold = peak(0, 0.295) * 0.1
      const offset = x.findIndex((v) => Math.abs(v) >= threshold) / r - 0.122792
      const origin = Math.abs(offset) < 0.0008 ? 0 : offset
      let latest = 0,
        guard = 0,
        loudest = 0,
        quietest = 1
      const stats = []
      for (const [key, e] of Object.entries(bank)) {
        const a = origin + e.start,
          z = a + e.duration
        const p = peak(a, z)
        let i = Math.round(a * r)
        while (i < z * r && Math.abs(x[i]) < p * 0.1) i++
        const ms = 1000 * (i / r - a)
        const bleed = peak(a - 0.04, a - 0.02)
        latest = Math.max(latest, ms)
        guard = Math.max(guard, bleed)
        loudest = Math.max(loudest, p)
        quietest = Math.min(quietest, p)
        stats.push([key, p, ms, bleed])
      }
      probe.resume()
      return {
        rate: r,
        seconds: b.duration,
        channels: b.numberOfChannels,
        origin,
        latest,
        guard,
        loudest,
        quietest,
        stats,
      }
    }, bank)
    const { stats, ...summary } = metrics
    console.log('45 offline cue boundaries', summary)
    assert.equal(metrics.channels, 1)
    assert.equal(stats.length, 45)
    assert(metrics.latest < 5 && metrics.guard < 0.0002 && metrics.loudest < 0.99 && metrics.quietest > 0.05)
    const range = await page.evaluate(async () => {
      const res = await fetch('./audio/sfx-sprite.mp3', { headers: { Range: 'bytes=-53' } })
      return [res.status, res.headers.get('content-range'), ...new Uint8Array(await res.arrayBuffer())]
    })
    assert.deepEqual(range, [
      206,
      'bytes ' + (original.length - 53) + '-' + (original.length - 1) + '/' + original.length,
      ...original.subarray(-53),
    ])
    await tap('[data-act=play]')
    await page.locator('.mh-root').waitFor({ timeout: 35000 })
    await ready()
    await tap('.mh-quick [data-buy]')
    await page.waitForFunction(
      ({ till, origin }) => probe.starts.some((s) => s.bank && Math.abs(s.offset - origin - till) < 0.0001),
      { till: bank.till.start, origin: metrics.origin },
    )
    const p = await page.evaluate(() => ({
      starts: probe.starts,
      reads: probe.reads,
      decodes: probe.decodes,
    }))
    assert.equal(p.decodes, 1)
    // Two main-thread sprite requests and the deliberate suffix request above.
    assert.equal(p.reads.length, 3)
    assert(!p.starts[0].bank && p.starts[0].size < 0.6)
    for (const s of p.starts.filter((s) => s.bank)) {
      const e = Object.values(bank).find((v) => Math.abs(v.start + metrics.origin - s.offset) < 0.0001)
      assert(e && s.duration <= e.duration && s.rate >= 0.56 && s.rate <= 1.65)
    }
    console.log(
      'Unlock before decode, UI, purchase, suffix range and single bank passed',
      p.starts.length,
      'starts',
    )
    await page.close()
    if (!process.env.SITE) await mixBattle(tools)
  },
  [844, 390],
  process.env.MOBILE_WEBKIT === '1',
)
