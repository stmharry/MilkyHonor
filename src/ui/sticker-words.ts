import { tr } from '../i18n.ts'
import type { StickerId } from '../sim/stickers.ts'
import type { Lang, Words } from '../sim/types.ts'

const names: Record<StickerId, Words> = {
  smug: ['奶蛙得意', 'Smug Frog', '奶蛙得意'],
  grin: ['奶狗咧嘴', 'Dog Grin', '奶狗咧嘴'],
  shook: ['奶雞震驚', 'Shook Rooster', '奶鸡震惊'],
  gg: ['豆奶讚啦', 'Soy GG', '豆奶赞啦'],
  sly: ['奶皮子偷瞄', 'Sly Veil', '奶皮子偷瞄'],
  sweat: ['奶蛋冒汗', 'Egg Panic', '奶蛋冒汗'],
  cheers: ['奶蛙歡呼', 'Frog Cheers', '奶蛙欢呼'],
  huh: ['小奶蛙問號', 'Little Frog?', '小奶蛙问号'],
}

export function stickerName(lang: Lang, id: StickerId) {
  return tr(lang, names[id])
}
