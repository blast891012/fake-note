/**
 * Flipbook reveal: the last secret input is stored instead of written, and a flipbook block
 * in a long note animates it while you scroll. Each frame is a grid of full-width
 * characters (square cells); random characters settle one by one until the answer is
 * spelled out in big “text pixels”.
 */

import type { Block } from '../types';
import { uid } from './id';

export type RevealMode = 'handwriting' | 'flipbook';
const REVEAL_KEY = 'fake-note:reveal';
const RESULT_KEY = 'fake-note:flip-result';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: this session only */
  }
}

export const getRevealMode = (): RevealMode => (read(REVEAL_KEY) === 'flipbook' ? 'flipbook' : 'handwriting');
export const setRevealMode = (mode: RevealMode) => write(REVEAL_KEY, mode);
export const getFlipResult = (): string | null => read(RESULT_KEY);
export const setFlipResult = (text: string) => write(RESULT_KEY, text);

export const FLIP_COLS = 40;
export const FLIP_ROWS = 40;
/** Frames before the answer is complete (the last one is the answer itself). */
export const FLIP_FRAMES = 40;

const BLANK = '　'; // full-width space keeps the grid square
const INK = '國圖龍靈鬱讚驚體響麗聽變';
const JUNK = '的一是了我不人在他有這中大來上個國到說們為子和你地出道也時年得就那要下以生會自著去之過家學對可她裡後小麼心多天而能好都然沒日於起還發成事只作當想看文無開手十用主行方又如前所本見經頭面公同三已老從動兩長知民樣現分將外但身些與高意進把法此實回二理美點月明其種聲全工己話兒者向情部正名定女問力機給等幾很業最間新什打便位因重被走電四第門相次東政海口使教西再平真聽世氣信北少關并內加化由卻代軍產入先山五太水萬市眼體別處總才場師書比住員九笑性通目華報立馬命張活難神數件安表原車白應路期叫死常提感金何更反合放做系計或司利受光王果親界及今京務制解各任至清物台象記邊共風戰干接它許八特覺望直服毛林題建南度統色字請交愛讓認算論百吃義科怎元社術結六功指思非流每青管夫連遠資隊跟帶花快條院變聯言權往展該領傳近留紅治決周保達辦運武半候七必城父強步完革深區即求品士轉量空甚眾技輕程告江語英基派滿式李息寫呢識極令黃德收臉錢黨倒未持取設始版雙歷越史商千片容研像找友孩站廣改議形委早房音火際則首單據導影失拿網香似斯專石若兵弟誰校讀志飛觀爭究包組造落視濟喜離雖壞兄';

/** Small seeded RNG so a given answer always flips the same way. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

/** Splits long names over two lines (阿拉伯聯合大公國 → 阿拉伯聯 / 合大公國). */
function layoutLines(text: string): string[] {
  const chars = [...text];
  if (chars.length <= 4) return [text];
  const first = Math.ceil(chars.length / 2);
  return [chars.slice(0, first).join(''), chars.slice(first).join('')];
}

/** Which cells of the COLS×ROWS grid are “ink” for `text`, rendered with a bold system font. */
export function answerMask(text: string): boolean[] {
  const canvas = document.createElement('canvas');
  canvas.width = FLIP_COLS;
  canvas.height = FLIP_ROWS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const mask = new Array<boolean>(FLIP_COLS * FLIP_ROWS).fill(false);
  if (!ctx) return mask;
  const lines = layoutLines(text);
  const family = '-apple-system, "PingFang TC", "Heiti TC", "Noto Sans CJK TC", sans-serif';
  const pad = 2;
  let size = (FLIP_ROWS - pad * 2) / lines.length;
  ctx.font = `900 ${size}px ${family}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (widest > FLIP_COLS - pad * 2) size *= (FLIP_COLS - pad * 2) / widest;
  ctx.font = `900 ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  const lineH = size * 1.05;
  lines.forEach((l, i) => {
    ctx.fillText(l, FLIP_COLS / 2, FLIP_ROWS / 2 + (i - (lines.length - 1) / 2) * lineH);
  });
  const data = ctx.getImageData(0, 0, FLIP_COLS, FLIP_ROWS).data;
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 110;
  return mask;
}

/**
 * The flipbook pages for `text`: FLIP_FRAMES strings of FLIP_ROWS lines each. Every cell
 * starts as a random character that changes from page to page; at its own moment it
 * settles, to a dense character if it is part of the answer or to a blank otherwise.
 */
export function flipFrames(text: string): string[] {
  const mask = answerMask(text);
  const rand = rng(hash(text));
  const n = mask.length;
  // Settle moments: blanks clear a little earlier than the ink fills in, so the answer emerges.
  const settle = mask.map((ink) => (ink ? 0.25 + rand() * 0.7 : 0.08 + rand() * 0.75));
  const inkChar = mask.map(() => INK[Math.floor(rand() * INK.length)]);
  const frames: string[] = [];
  for (let f = 0; f < FLIP_FRAMES; f++) {
    const p = f / (FLIP_FRAMES - 1);
    let out = '';
    for (let i = 0; i < n; i++) {
      if (i && i % FLIP_COLS === 0) out += '\n';
      if (p >= settle[i] || f === FLIP_FRAMES - 1) out += mask[i] ? inkChar[i] : BLANK;
      else out += JUNK[Math.floor(rand() * JUNK.length)];
    }
    frames.push(out);
  }
  return frames;
}

const BEFORE = `讀書筆記
這個月讀的是一本講記憶的書，作者說人其實很少真的「記住」什麼，大部分時候是在每次回想時重新拼湊。
第一章舉了很多例子：目擊證人的證詞、童年的畫面、甚至昨天晚餐吃了什麼，都可能在不知不覺中被改寫。
我印象最深的是一個實驗：受試者看完一段影片後，只要問題裡換一個動詞，他們對車速的估計就差了將近一倍。
第二章講注意力。我們以為自己看到了整個畫面，其實只有很小一塊是清楚的，其他都是大腦自己補上去的。
作者用魔術當例子，說魔術師最厲害的不是手法，而是決定觀眾什麼時候看、看哪裡。
這讓我想到上次去看表演，明明一直盯著，最後還是完全不知道發生了什麼。
第三章比較難，在講「選擇」。很多時候我們以為是自己做的決定，其實早就被環境、順序、甚至用字給引導了。
書裡說，當選項一次全部攤開時，人反而會傾向選最先想到的那一個。
下面是我照著書裡的練習做的：心裡先想好一個答案，然後快速往下滑，讓眼睛不要停在任何一個字上。`;

const AFTER = `作者說這個練習的重點不是「看到」什麼，而是發現自己的眼睛有多容易被帶著走。
第四章講習慣，跟記憶的關係比我想的還密切。很多動作我們做了上千次，卻說不出細節。
例如每天走的路上有幾個紅綠燈、家門口的鑰匙是往哪個方向轉，大部分人都答不出來。
最後一章比較像總結：與其相信自己記得什麼，不如多留下紀錄，這也是我開始寫這些筆記的原因。
下個月想讀的書：
・一本講決策的心理學
・一本旅行散文
・朋友推薦的推理小說`;

/** The flipbook template note: ordinary-looking reading notes with the flipbook in the middle. */
export function flipbookNoteBlocks(): Block[] {
  const lines = (text: string): Block[] => text.split('\n').map((t) => ({ id: uid(), type: 'text', text: t }));
  return [...lines(BEFORE), { id: uid(), type: 'flipbook' }, ...lines(AFTER)];
}
