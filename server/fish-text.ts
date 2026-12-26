import { Converter } from 'opencc-js/t2cn'

// The tw2s profile handles character variants, without tw2sp's regional
// vocabulary substitutions. Keep this dependency on the host/authoring side.
const glyphs = Converter({ from: 'tw', to: 'cn' })
const boundary =
  /(?<=[\p{sc=Latin}0-9])(?=[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}])|(?<=[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}])(?=[\p{sc=Latin}0-9])/gu

/** Only the spoken part of a Fish request. Insert host directions afterwards. */
export function fishText(plain: string): string {
  return glyphs(plain.normalize('NFC')).replace(boundary, ' ').trim().replace(/\s+/gu, ' ')
}
