import { useEffect, useState } from 'preact/hooks';
import type { Lang } from '../types';
import { getItem, setItem } from './local';

const en = {
  'home.title': 'Keep a list of what to talk about next time you meet.',
  'home.lead': 'Note things as they come to mind, then pick the ones for next time.',
  'home.namePlaceholder': 'Name of the list, e.g. Kim and Kelly',
  'home.nameLabel': 'Name of the list',
  'home.create': 'Make the list',
  'home.createFailed': 'Couldn’t make the list. Check your connection and try again.',
  'home.recent': 'Lists opened on this device',
  'home.today': 'Today',
  'home.yesterday': 'Yesterday',

  'nf.title': 'This list doesn’t exist',
  'nf.body': 'Check the address you were sent, or make a new list.',
  'nf.home': 'Make a new list',
  'load.failed': 'Couldn’t open the list. Check your connection.',
  'load.retry': 'Try again',

  'board.backlog': 'Backlog',
  'board.next': 'Next meeting',
  'board.boards': 'Boards',
  'board.discussed': 'Discussed',
  'board.emptyDiscussed': 'Nothing discussed yet. Tick a subject once you have talked about it.',
  'search.placeholder': 'Search',
  'crop.title': 'Frame the picture',
  'crop.hint': 'Drag to move, zoom to resize.',
  'crop.zoom': 'Zoom',
  'crop.other': 'Choose another picture',
  'crop.cancel': 'Cancel',
  'crop.save': 'Save',
  'search.clear': 'Clear the search',
  'search.none': 'Nothing matches “{q}”.',
  'board.rename': 'Rename this board',
  'board.nameLabel': 'Name of the board',
  'board.emptyBacklog': 'Nothing here yet. Write the first subject in the card above.',
  'board.emptyNext': 'Nothing planned for next time yet. Send subjects here from {backlog} with the arrow.',

  'composer.placeholder': 'Add a subject',
  'composer.desc': 'Details, if needed',
  'composer.add': 'Add',
  'composer.hint': 'Type @ to mention someone, / for priority and more',
  'composer.uploading': 'Adding the picture…',
  'composer.pickParent': 'Which subject does it go under?',
  'composer.noParent': 'No subject with that name',
  'composer.remove': 'Remove',
  'cmd.subtalk': 'Put it under another subject',
  'cmd.next': 'Add it to {next}',
  'cmd.backlog': 'Add it to {backlog}',

  'prio.0': 'No priority',
  'prio.1': 'Nice to talk about',
  'prio.2': 'Should talk about',
  'prio.3': 'Must talk about',
  'prio.4': 'Urgent: talk about this first',
  'prio.label': 'Priority',

  'card.subject': 'Subject',
  'card.more': 'Show everything',
  'card.less': 'Show less',
  'card.edit': 'Edit',
  'card.descPrompt': 'Add details',
  'card.toNext': 'Add to {next}',
  'card.toBacklog': 'Back to {backlog}',
  'card.done': 'Talked about it',
  'card.markDiscussed': 'Mark as discussed',
  'card.conclusion': 'Conclusion',
  'card.conclusionPrompt': 'What did you conclude?',
  'card.restore': 'Restore',
  'card.restoreTip': 'Back to {board}',
  'card.actions': 'More actions',
  'card.unnest': 'Make it a subject of its own',
  'card.delete': 'Delete',
  'card.sub.one': '1 sub-subject',
  'card.sub.many': '{n} sub-subjects',
  'card.translated': 'Translated ·',
  'card.original': 'Original ·',
  'card.showOriginal': 'Show original',
  'card.showTranslation': 'Show translation',
  'card.nestHint': 'Let go to put it under this subject',

  'toast.deleted': 'Subject deleted',
  'toast.discussed': 'Marked as discussed',
  'toast.undo': 'Undo',
  'toast.saveFailed': 'Couldn’t save that change. Check your connection.',
  'toast.uploadFailed': 'Couldn’t add the picture.',
  'conn.reconnecting': 'Reconnecting…',

  'editor.addPicture': 'Add a picture',
  'editor.done': 'Done',

  'who.title': 'Who are you?',
  'who.sub': 'Pick your name, so everyone can see who proposed what.',
  'who.new': 'New person',
  'who.name': 'Name',
  'who.photo': 'Add a photo',
  'who.changePhoto': 'Change photo',
  'who.note': 'A photo is optional. Without one, people see the initial.',
  'who.back': 'Back',
  'who.join': 'Join',
  'who.you': 'People',
  'who.add': 'Add',
  'who.close': 'Close',

  'header.home': 'All lists',
  'header.rename': 'Rename the list',
  'header.nameLabel': 'Name of the list',
  'header.language': 'Language',
  'header.soundOn': 'Turn sounds off',
  'header.soundOff': 'Turn sounds on',
  'header.me': 'Change who you are',
  'theme.group': 'Theme',
  'theme.auto': 'Follows sunrise and sunset where you are',
  'theme.light': 'Always light',
  'theme.dark': 'Always dark',
};

type Key = keyof typeof en;

const zh: Record<Key, string> = {
  'home.title': '下次见面想聊什么，一起记在这里',
  'home.lead': '想到什么先记下来，见面前再挑出这次要聊的。',
  'home.namePlaceholder': '清单名称，比如“小金和小凯”',
  'home.nameLabel': '清单名称',
  'home.create': '创建清单',
  'home.createFailed': '没能创建清单，请检查网络后再试。',
  'home.recent': '在这台设备上打开过的清单',
  'home.today': '今天',
  'home.yesterday': '昨天',

  'nf.title': '找不到这个清单',
  'nf.body': '请检查收到的链接，或者新建一个清单。',
  'nf.home': '新建清单',
  'load.failed': '没能打开清单，请检查网络。',
  'load.retry': '重试',

  'board.backlog': '待聊',
  'board.next': '下次聊',
  'board.boards': '看板',
  'board.discussed': '已聊过',
  'board.emptyDiscussed': '还没有聊过的话题。聊完一个话题，点它的勾。',
  'search.placeholder': '搜索',
  'crop.title': '调整头像',
  'crop.hint': '拖动来移动，缩放来调整大小。',
  'crop.zoom': '缩放',
  'crop.other': '换一张图片',
  'crop.cancel': '取消',
  'crop.save': '保存',
  'search.clear': '清除搜索',
  'search.none': '没有找到“{q}”。',
  'board.rename': '修改看板名称',
  'board.nameLabel': '看板名称',
  'board.emptyBacklog': '这里还是空的，在上面写下第一个话题吧。',
  'board.emptyNext': '“{next}”还没有话题。点一下“{backlog}”里话题上的箭头，就能加到这里。',

  'composer.placeholder': '写下一个话题',
  'composer.desc': '补充说明（可不填）',
  'composer.add': '添加',
  'composer.hint': '输入 @ 提到某人，输入 / 设置优先级等',
  'composer.uploading': '正在添加图片…',
  'composer.pickParent': '放到哪个话题下面？',
  'composer.noParent': '没有叫这个名字的话题',
  'composer.remove': '去掉',
  'cmd.subtalk': '放到另一个话题下面',
  'cmd.next': '放进“{next}”',
  'cmd.backlog': '放进“{backlog}”',

  'prio.0': '不标优先级',
  'prio.1': '有空再聊',
  'prio.2': '应该聊',
  'prio.3': '一定要聊',
  'prio.4': '紧急，先聊这个',
  'prio.label': '优先级',

  'card.subject': '话题',
  'card.more': '展开',
  'card.less': '收起',
  'card.edit': '编辑',
  'card.descPrompt': '补充说明',
  'card.toNext': '加到“{next}”',
  'card.toBacklog': '放回“{backlog}”',
  'card.done': '聊过了',
  'card.markDiscussed': '标为已聊过',
  'card.conclusion': '结论',
  'card.conclusionPrompt': '聊出了什么结论？',
  'card.restore': '恢复',
  'card.restoreTip': '放回“{board}”',
  'card.actions': '更多操作',
  'card.unnest': '拆成独立话题',
  'card.delete': '删除',
  'card.sub.one': '1 个子话题',
  'card.sub.many': '{n} 个子话题',
  'card.translated': '已翻译 ·',
  'card.original': '原文 ·',
  'card.showOriginal': '查看原文',
  'card.showTranslation': '查看译文',
  'card.nestHint': '松手，放到这个话题下面',

  'toast.deleted': '话题已删除',
  'toast.discussed': '已标为聊过',
  'toast.undo': '撤销',
  'toast.saveFailed': '修改没能保存，请检查网络。',
  'toast.uploadFailed': '图片没能添加。',
  'conn.reconnecting': '正在重新连接…',

  'editor.addPicture': '添加图片',
  'editor.done': '完成',

  'who.title': '你是哪位？',
  'who.sub': '选一下自己的名字，大家就知道每个话题是谁提的。',
  'who.new': '新成员',
  'who.name': '名字',
  'who.photo': '添加头像',
  'who.changePhoto': '换头像',
  'who.note': '头像可以不加，不加就显示名字的第一个字。',
  'who.back': '返回',
  'who.join': '加入',
  'who.you': '成员',
  'who.add': '添加',
  'who.close': '关闭',

  'header.home': '所有清单',
  'header.rename': '修改清单名称',
  'header.nameLabel': '清单名称',
  'header.language': '语言',
  'header.soundOn': '关闭提示音',
  'header.soundOff': '打开提示音',
  'header.me': '切换身份',
  'theme.group': '外观',
  'theme.auto': '跟随你所在地的日出日落',
  'theme.light': '始终浅色',
  'theme.dark': '始终深色',
};

const tables: Record<Lang, Record<Key, string>> = { en, zh };

function detect(): Lang {
  const saved = getItem<string | null>('lang', null);
  if (saved === 'en' || saved === 'zh') return saved;
  const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]) || [];
  for (const l of langs) {
    const v = (l || '').toLowerCase();
    if (v.startsWith('zh')) return 'zh';
    if (v.startsWith('en')) return 'en';
  }
  return 'en';
}

let current: Lang = detect();
const subs = new Set<(l: Lang) => void>();

function applyDocLang() {
  document.documentElement.lang = current === 'zh' ? 'zh-CN' : 'en';
}
applyDocLang();

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang) {
  current = l;
  setItem('lang', l);
  applyDocLang();
  subs.forEach((f) => f(l));
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = tables[current][key] ?? en[key] ?? key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}

export type TKey = Key;

const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

/** The language a piece of text is written in, as an HTML lang value. */
export function langOfText(text: string, hint?: string): 'zh-CN' | 'en' {
  if (hint === 'zh') return 'zh-CN';
  if (hint === 'en') return 'en';
  return HAN.test(text) ? 'zh-CN' : 'en';
}

/** A lang attribute for text that is not in the interface language, else undefined. */
export function langAttr(text: string, hint?: string): string | undefined {
  const l = langOfText(text, hint);
  const ui = current === 'zh' ? 'zh-CN' : 'en';
  if (l === ui) return undefined;
  // Latin names and numbers read fine inside Chinese; only mark Chinese inside English, and
  // English only when the text was really written in English.
  if (l === 'en' && hint !== 'en') return undefined;
  return l;
}

/** Re-render on language change; returns the current language. */
export function useLang(): Lang {
  const [l, setL] = useState(current);
  useEffect(() => {
    subs.add(setL);
    return () => {
      subs.delete(setL);
    };
  }, []);
  return l;
}
