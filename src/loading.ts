import { tr, tx } from './i18n.ts'
import type { Lang, Mode, Words } from './sim/types.ts'

export const downloading: Words = ['正在下載新版資源', 'Downloading update', '正在下载新版资源']

const screens = {
  home: ['正在召集奶家人…', 'Gathering the family…', '正在召集奶家人…'],
  lobby: ['正在開啟房間…', 'Opening rooms…', '正在开启房间…'],
  broadcast: ['正在接通觀戰席…', 'Opening spectator view…', '正在接通观战席…'],
  draft: ['正在準備選角…', 'Preparing the draft…', '正在准备选角…'],
  panel: ['正在翻開手冊…', 'Opening the handbook…', '正在翻开手册…'],
} satisfies Record<string, Words>

export type Route = keyof typeof screens | Mode
export type Loading = ReturnType<typeof loadingProgress>

/** Each transition owns its checkpoints. A stalled stage never advances on a timer. */
export function loadingProgress(route: Route, lang: Lang, render: (percent: number, label: string) => void) {
  const battle = route === 'classic' || route === 'aram' || route === 'duel'
  let last = -1
  const report = (percent: number, label: string) => {
    if (!Number.isFinite(percent) || percent < last || last === 100) return
    last = percent
    render(percent, label)
  }
  const drawing = tx(lang, '正在繪製首幀畫面…', 'Rendering first frame…', '正在绘制首帧画面…')
  report(0, battle
    ? tx(lang, '正在載入戰場模組…', 'Loading arena modules…', '正在加载战场模块…')
    : tr(lang, screens[route]))
  return {
    battle,
    modulesReady() {
      report(battle ? 10 : 40, tx(lang, '正在載入字型…', 'Loading fonts…', '正在加载字体…'))
    },
    fontsReady() {
      if (battle) report(15, tx(lang, '正在建構戰場地形…', 'Building battlefield terrain…', '正在构建战场地形…'))
      else report(55, tx(lang, '正在準備介面…', 'Preparing the interface…', '正在准备界面…'))
    },
    terrainReady() {
      report(26, tx(lang, '正在部署戰鬥介面…', 'Setting up controls…', '正在部署战斗界面…'))
    },
    warm(fraction: number, heroes: number, total: number) {
      if (fraction === 1) return report(85, drawing)
      if (fraction < 0 || fraction > 1) return
      const label = tx(lang, '正在預熱英雄與光影', 'Warming heroes & shaders', '正在预热英雄与光影')
      report(30 + Math.floor(55 * fraction), label + (total ? ' (' + heroes + '/' + total + ')' : '') + '…')
    },
    mounted() {
      report(85, drawing)
    },
    waiting() {
      report(95, tx(lang, '場地就緒，等候其他玩家…', 'Arena ready. Waiting for players…', '场地就绪，等候其他玩家…'))
    },
    finish() {
      report(100, tx(lang, '載入完成', 'Ready', '加载完成'))
    },
  }
}
