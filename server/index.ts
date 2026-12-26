import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../src/sim/game.ts'
import {itemList} from '../src/sim/items.ts'
import {createHost} from './http.ts'

export function createGameServer(dist=process.env.DIST || 'dist') {
  return createHost(resolve(dist),options=>new Game(options),new Set(itemList.map(i=>i.id)))
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const host=process.env.HOST || '0.0.0.0'
  const port=Number(process.env.PORT ?? 7865)
  if (!Number.isInteger(port) || port<0 || port>65535) throw new Error('Invalid PORT')
  const game=createGameServer()
  game.server.listen(port,host,()=>{
    const address=game.server.address()
    console.log('Honor of Milky listening on',address)
  })
  const shutdown=()=>void game.close()
  process.once('SIGINT',shutdown)
  process.once('SIGTERM',shutdown)
}
