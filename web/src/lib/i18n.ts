import { useEffect, useState } from 'preact/hooks';
import type { Lang } from '../types';
import { getItem, setItem } from './local';

const en = {
  'home.title': 'One list of what to talk about, shared by the whole team.',
  'home.lead': 'Note subjects as they come up, then pick the ones for the next meeting.',
  'home.namePlaceholder': 'Name of the list, e.g. Hardware weekly',
  'home.nameLabel': 'Name of the list',
  'home.create': 'Make the list',
  'home.note': 'You get a link to send to your team. Anyone who has it can add and edit subjects.',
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
  'board.emptyBacklog': 'Nothing here yet. Write the first subject on the line above.',
  'board.emptyNext': 'Nothing planned for the next meeting yet. Send subjects here from the backlog with the arrow.',

  'composer.placeholder': 'Add a subject',
  'composer.desc': 'Details, if needed',
  'composer.add': 'Add',
  'composer.hint': 'Type @ to mention someone, / for priority and more',
  'composer.uploading': 'Adding the picture…',
  'composer.pickParent': 'Which subject does it go under?',
  'composer.noParent': 'No subject with that name',
  'composer.remove': 'Remove',
  'cmd.subtalk': 'Put it under another subject',
  'cmd.next': 'Add it to the next meeting',
  'cmd.backlog': 'Add it to the backlog',

  'prio.0': 'No priority',
  'prio.1': 'Nice to cover',
  'prio.2': 'Should cover',
  'prio.3': 'Must cover',
  'prio.4': 'Urgent: talk about this first',
  'prio.label': 'Priority',

  'card.subject': 'Subject',
  'card.more': 'Show everything',
  'card.less': 'Show less',
  'card.edit': 'Edit',
  'card.toNext': 'Add to next meeting subjects',
  'card.toBacklog': 'Back to backlog',
  'card.markDiscussed': 'Mark as discussed',
  'card.markNotDiscussed': 'Not discussed after all',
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
  'toast.undo': 'Undo',
  'toast.saveFailed': 'Couldn’t save that change. Check your connection.',
  'toast.uploadFailed': 'Couldn’t add the picture.',
  'conn.reconnecting': 'Reconnecting…',

  'editor.addPicture': 'Add a picture',
  'editor.done': 'Done',

  'who.title': 'Who are you?',
  'who.sub': 'Pick your name, so everyone can see who proposed what.',
  'who.new': 'New person',
  'who.name': 'Your name',
  'who.photo': 'Add a photo',
  'who.changePhoto': 'Change photo',
  'who.note': 'A photo is optional. Without one, people see your initial.',
  'who.back': 'Back',
  'who.join': 'Join',
  'who.you': 'You',
  'who.someoneElse': 'Someone else is using this device?',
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
  'home.title': '全组共用的一张议题清单',
  'home.lead': '想到什么先记下来，开会前再挑出这次要聊的。',
  'home.namePlaceholder': '清单名称，比如“硬件周会”',
  'home.nameLabel': '清单名称',
  'home.create': '创建清单',
  'home.note': '创建后把链接发给同事，拿到链接的人都能添加和修改议题。',
  'home.createFailed': '没能创建清单，请检查网络后再试。',
  'home.recent': '在这台设备上打开过的清单',
  'home.today': '今天',
  'home.yesterday': '昨天',

  'nf.title': '找不到这个清单',
  'nf.body': '请检查收到的链接，或者新建一个清单。',
  'nf.home': '新建清单',
  'load.failed': '没能打开清单，请检查网络。',
  'load.retry': '重试',

  'board.backlog': '待议',
  'board.next': '下次会议',
  'board.boards': '看板',
  'board.discussed': '已讨论',
  'board.emptyBacklog': '这里还是空的，在上面写下第一个议题吧。',
  'board.emptyNext': '下次会议还没有议题。点一下待议里议题上的箭头，就能加到这里。',

  'composer.placeholder': '写下一个议题',
  'composer.desc': '补充说明（可不填）',
  'composer.add': '添加',
  'composer.hint': '输入 @ 提到同事，输入 / 设置优先级等',
  'composer.uploading': '正在添加图片…',
  'composer.pickParent': '放到哪个议题下面？',
  'composer.noParent': '没有叫这个名字的议题',
  'composer.remove': '去掉',
  'cmd.subtalk': '放到另一个议题下面',
  'cmd.next': '放进下次会议',
  'cmd.backlog': '放进待议',

  'prio.0': '不标优先级',
  'prio.1': '有空再聊',
  'prio.2': '应该聊',
  'prio.3': '一定要聊',
  'prio.4': '紧急，先聊这个',
  'prio.label': '优先级',

  'card.subject': '议题',
  'card.more': '展开',
  'card.less': '收起',
  'card.edit': '编辑',
  'card.toNext': '加入下次会议的议题',
  'card.toBacklog': '放回待议',
  'card.markDiscussed': '标为已讨论',
  'card.markNotDiscussed': '改回未讨论',
  'card.actions': '更多操作',
  'card.unnest': '拆成独立议题',
  'card.delete': '删除',
  'card.sub.one': '1 个子议题',
  'card.sub.many': '{n} 个子议题',
  'card.translated': '已翻译 ·',
  'card.original': '原文 ·',
  'card.showOriginal': '查看原文',
  'card.showTranslation': '查看译文',
  'card.nestHint': '松手，放到这个议题下面',

  'toast.deleted': '议题已删除',
  'toast.undo': '撤销',
  'toast.saveFailed': '修改没能保存，请检查网络。',
  'toast.uploadFailed': '图片没能添加。',
  'conn.reconnecting': '正在重新连接…',

  'editor.addPicture': '添加图片',
  'editor.done': '完成',

  'who.title': '你是哪位？',
  'who.sub': '选一下自己的名字，大家就知道每个议题是谁提的。',
  'who.new': '新成员',
  'who.name': '你的名字',
  'who.photo': '添加头像',
  'who.changePhoto': '换头像',
  'who.note': '头像可以不加，不加就显示名字的第一个字。',
  'who.back': '返回',
  'who.join': '加入',
  'who.you': '我',
  'who.someoneElse': '换其他人用这台设备？',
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
