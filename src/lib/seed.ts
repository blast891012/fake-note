import { DEFAULT_FOLDER_ID, type AppData, type Block, type Note } from '../types';
import { uid } from './id';
import { BUILTIN_TEMPLATE_ID, builtinTemplate, countryNoteBlocks } from './magic';

const DAY = 86_400_000;

function t(text: string): Block {
  return { id: uid(), type: 'text', text };
}
function c(text: string, checked = false): Block {
  return { id: uid(), type: 'check', text, checked };
}

function note(daysAgo: number, blocks: Block[], extra: Partial<Note> = {}): Note {
  const ts = Date.now() - daysAgo * DAY - Math.floor(Math.random() * 3_600_000);
  return {
    id: uid(),
    folderId: DEFAULT_FOLDER_ID,
    blocks,
    createdAt: ts - 3 * DAY,
    updatedAt: ts,
    pinned: false,
    locked: false,
    deletedAt: null,
    ...extra,
  };
}

export function seedData(): AppData {
  const countryNote = note(5, countryNoteBlocks());
  return {
    version: 1,
    folders: [{ id: DEFAULT_FOLDER_ID, name: 'Notes', createdAt: 0 }],
    settings: {
      sortBy: 'edited',
      groupByDate: true,
      gallery: false,
      passwordHash: null,
      passwordHint: '',
      activeTemplateId: BUILTIN_TEMPLATE_ID,
    },
    templates: [builtinTemplate(countryNote.id)],
    notes: [
      note(0, [t('購物清單'), c('牛奶', true), c('雞蛋'), c('吐司'), c('咖啡豆')]),
      note(1, [t('日常紀錄'), t('今天天氣很好，去河濱公園散步。'), t('晚上看了一部電影。')]),
      note(3, [t('旅行計畫'), t('十月連假去花蓮'), c('訂火車票'), c('訂民宿'), c('查太魯閣步道')]),
      countryNote,
      note(12, [t('書本紀錄'), t('原子習慣：每天進步 1%，一年後你會強大 37 倍')]),
      note(40, [t('食譜：番茄炒蛋'), t('番茄 2 顆、雞蛋 3 顆、蔥 1 根'), t('先炒蛋再炒番茄，最後加糖和鹽調味。')]),
      note(200, [t('電影清單'), c('星際效應', true), c('全面啟動', true), c('天能')]),
    ],
  };
}
