import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseAst, type Plugin } from 'vite'

// libopus-wasm 0.5.2 ships an Emscripten single-file module. Workerd accepts
// precompiled module imports, never new executable code from response bytes.
// Extract only this pinned library's literal at build time and retain its JS
// memory and codec bindings. A changed Emscripten layout must fail the build.
export function opusBuild(): Plugin {
  return {
    name: 'milky-opus-module',
    enforce: 'pre',
    transform(source, id) {
      if (!id.endsWith('/libopus-wasm/dist/generated/libopus.generated.mjs')) return
      const program = parseAst(source)
      const factory = program.body[0]
      const parts = factory.type === 'FunctionDeclaration' ? (factory.body?.body ?? []) : []
      const binary = parts.find((p) => p.type === 'FunctionDeclaration' && p.id?.name === 'findWasmBinary')
      const statement = binary?.type === 'FunctionDeclaration' && binary.body?.body[0]
      const call = statement && statement.type === 'ReturnStatement' && statement.argument
      const literal = call && call.type === 'CallExpression' && call.arguments[0]
      if (!literal || literal.type !== 'Literal' || typeof literal.value !== 'string')
        throw Error('Unexpected Opus loader')
      const data = literal.value
      const bytes = Buffer.alloc(data.length)
      for (let i = 0; i < data.length; i++) {
        const code = data.charCodeAt(i)
        bytes[i] = (~code >> 8) & code // Emscripten binaryDecode
      }
      if (
        createHash('sha256').update(bytes).digest('hex') !==
        '6598556c6fb523e7059400c679337af2a958318528b324680e9311337ec2bd29'
      )
        throw Error('Unexpected libopus binary')
      const dir = resolve('.cloudflare/compiled')
      mkdirSync(dir, { recursive: true })
      const path = resolve(dir, 'libopus.wasm')
      writeFileSync(path, bytes)
      const glue = source
        .replace(/var ENVIRONMENT_IS_WEB=.*?var out=/s, 'var quit_=(_,e)=>{throw e};var out=')
        .replace(/function findWasmBinary\(\).*?function getWasmImports\(/s, 'function getWasmImports(')
        .replace(
          /var instantiateWasm=Module\["instantiateWasm"\].*?return receiveInstance\(result.instance\)/s,
          'return receiveInstance(new WebAssembly.Instance(opusModule,info))',
        )
      if (
        glue.length > 20000 ||
        !glue.includes('new WebAssembly.Instance(opusModule,info)') ||
        glue.includes('WebAssembly.instantiate(') ||
        glue.includes('node:fs')
      )
        throw Error('Unsupported Opus wrapper')
      return { code: 'import opusModule from ' + JSON.stringify(path) + ';\n' + glue, map: null }
    },
  }
}
