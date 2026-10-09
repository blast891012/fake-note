/**
 * Flipbook reveal: the last secret input is stored instead of written, and a flipbook block
 * in a long note animates it while you scroll. The page looks like an ordinary paragraph
 * of the note until it reaches the top; then it holds still and, page by page, its characters
 * scramble and settle until the answer is spelled out in big “text pixels”.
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

/** The page is a grid of full-width characters laid out exactly like the note's text. */
export const FLIP_COLS = 20;
export const FLIP_ROWS = 24;
/** Note text: 17px characters on 24px lines. */
export const FLIP_FONT = 17;
export const FLIP_LINE = 24;
/** Frames from the paragraph to the answer (the last one is the answer itself). */
export const FLIP_FRAMES = 40;

const BLANK = '\u3000'; // full-width space: one cell, invisible
const INK = '國圖龍靈鬱讚驚體響麗聽變';
const JUNK = '的一是了我不人在他有這中大來上個國到說們為子和你地出道也時年得就那要下以生會自著去之過家學對可她裡後小麼心多天而能好都然沒日於起還發成事只作當想看文無開手十用主行方又如前所本見經頭面公同三已老從動兩長知民樣現分將外但身些與高意進把法此實回二理美點月明其種聲全工己話兒者向情部正名定女問力機給等幾很業最間新什打便位因重被走電四第門相次東政海口使教西再平真世氣信北少關并內加化由卻代軍產入先山五太水萬市眼別處總才場師書比住員九笑性通目華報立馬命張活難神數件安表原車白應路期叫死常提感金何更反合放做系計或司利受光王果親界及今京務制解各任至清物台象記邊共風戰干接它許八特覺望直服毛林題建南度統色字請交愛讓認算論百吃義科怎元社術結六功指思非流每青管夫連遠資隊跟帶花快條院言權往展該領傳近留紅治決周保達辦運武半候七必城父強步完革深區即求品士轉量空甚眾技輕程告江語英基派滿式李息寫呢識極令黃德收臉錢黨倒未持取設始版雙歷越史商千片容研像找友孩站廣改議形委早房音火際則首單據導影失拿網香似斯專石若兵弟誰校讀志飛觀爭究包組造落視濟喜離雖壞兄';

/** What the page shows before it starts flipping: an ordinary paragraph of the notes. */
const PARAGRAPH =
  '我照著做了好幾次，發現一個很奇怪的現象：每次心裡先想好一個答案再往下滑，眼睛就會不自覺地去找跟它有關的字，好像整頁文字都在配合我。作者說這叫做選擇性注意，大腦會把跟目標有關的東西放大，其他的就自動忽略，所以我們常常覺得巧合特別多。書裡還提到一個有趣的實驗：請受試者快速翻一本書，再問他們剛剛看到了什麼，大部分人都說得出好幾個詞，但那些詞其實是他們心裡本來就在想的，而不是書上真的特別明顯。我覺得這一段寫得很好，因為它讓我開始懷疑，平常以為是自己看見的東西，有多少其實是自己想看見的。後面作者又舉了幾個廣告和新聞標題的例子，說明同一句話換一個順序或一個用詞，讀的人留下的印象就完全不同。這也讓我想起小時候玩過的手翻書，每一頁只差一點點，快速翻過去的時候，靜止的圖就好像真的動了起來，其實全部都是眼睛和大腦一起完成的。';

/** Closing punctuation a line should not start with (the browser avoids it too). */
const NO_LINE_START = '，。、：；！？」）』';

/** The paragraph broken into FLIP_ROWS × FLIP_COLS cells like the note's own line wrapping. */
function paragraphCells(): string[] {
  const chars = [...PARAGRAPH];
  const cells: string[] = [];
  let i = 0;
  for (let r = 0; r < FLIP_ROWS; r++) {
    let row = chars.slice(i, i + FLIP_COLS);
    // Keep punctuation off the start of the next line: carry the last character down with it.
    if (NO_LINE_START.includes(chars[i + FLIP_COLS] ?? '')) row = row.slice(0, -1);
    i += row.length;
    while (row.length < FLIP_COLS) row.push(BLANK);
    cells.push(...row);
  }
  return cells;
}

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

/**
 * Where each character of the answer goes, in cells: one or two characters one above the
 * other at full width, more in two columns.
 */
function slots(n: number): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  if (n <= 2) {
    const h = 11;
    const top = Math.round((FLIP_ROWS - n * h) / 2);
    for (let k = 0; k < n; k++) out.push({ x: 0, y: top + k * h, w: FLIP_COLS, h });
    return out;
  }
  const rows = Math.ceil(n / 2);
  const h = n <= 4 ? 8 : 6;
  const top = Math.round((FLIP_ROWS - rows * h) / 2);
  for (let k = 0; k < n; k++) out.push({ x: (k % 2) * 10, y: top + Math.floor(k / 2) * h, w: 10, h });
  return out;
}

/** Which cells are “ink” for `text`, rendered with a bold system font (fill + outline). */
export function answerMask(text: string): boolean[] {
  const mask = new Array<boolean>(FLIP_COLS * FLIP_ROWS).fill(false);
  const canvas = document.createElement('canvas');
  canvas.width = FLIP_COLS;
  canvas.height = FLIP_ROWS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return mask;
  const chars = [...text];
  const family = '-apple-system, "PingFang TC", "Heiti TC", "Noto Sans CJK TC", sans-serif';
  slots(chars.length).forEach((slot, k) => {
    // Draw in a square box of side slot.w, squashed to the slot's height (cells are tall).
    ctx.setTransform(1, 0, 0, slot.h / slot.w, slot.x, slot.y);
    ctx.font = `900 ${slot.w - 1}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = slot.w / 20;
    ctx.strokeText(chars[k], slot.w / 2, slot.w / 2 + 0.5);
    ctx.fillText(chars[k], slot.w / 2, slot.w / 2 + 0.5);
  });
  const data = ctx.getImageData(0, 0, FLIP_COLS, FLIP_ROWS).data;
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 80;
  return mask;
}

/**
 * The flipbook pages for `text`: FLIP_FRAMES strings of FLIP_ROWS lines. The first page is
 * the plain paragraph; each cell then scrambles at its own moment and later settles, to a
 * dense character if it is part of the answer or to a blank otherwise.
 */
export function flipFrames(text: string): string[] {
  const mask = answerMask(text);
  const para = paragraphCells();
  const rand = rng(hash(text));
  const scramble = mask.map(() => 0.03 + rand() * 0.4);
  // Blanks clear a little before the ink fills in, so the answer emerges from the noise.
  const settle = mask.map((ink, i) => Math.min(0.95, scramble[i] + 0.12 + rand() * (ink ? 0.5 : 0.4)));
  const inkChar = mask.map(() => INK[Math.floor(rand() * INK.length)]);
  const frames: string[] = [];
  for (let f = 0; f < FLIP_FRAMES; f++) {
    const p = f / (FLIP_FRAMES - 1);
    let out = '';
    for (let i = 0; i < mask.length; i++) {
      if (i && i % FLIP_COLS === 0) out += '\n';
      if (f === 0 || p < scramble[i]) out += para[i];
      else if (p >= settle[i] || f === FLIP_FRAMES - 1) out += mask[i] ? inkChar[i] : BLANK;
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
