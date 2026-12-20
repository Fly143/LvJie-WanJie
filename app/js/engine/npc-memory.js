// 按需 NPC 记忆：从存档检索命中人物，注入系统提示词
// 不做全量名册进 prompt；只在点名/当前场景时带档案

/**
 * 建索引：friends + 全图 people
 * @returns {Map<string, object>} 小写名 → 卡片
 */
import { ageLabel } from './util.js'
import { decayDao } from './dao.js'

/**
 * 追加一条同伴近况（交谈 / 记忆更新 / 同行起止）。
 * 统一存成字符串数组，读侧（提示词、档案块）直接可用；连续重复不入。
 */
export function addFriendHistory(f, text) {
  if (!f) return
  const t = String(text || '').trim().slice(0, 120)
  if (!t) return
  if (!Array.isArray(f.history)) f.history = []
  const last = f.history[f.history.length - 1]
  const lastText = typeof last === 'string' ? last : (last && last.text) || ''
  if (lastText === t) return
  f.history.push(t)
  if (f.history.length > 50) f.history = f.history.slice(-50)
}

/** 取最近 n 条近况文本（兼容旧档里的对象/字符串两种形态） */
export function friendRecentLines(f, n = 4) {
  return (Array.isArray(f && f.history) ? f.history : [])
    .slice(-n)
    .map(h => (typeof h === 'string' ? h : (h && h.text) || ''))
    .filter(Boolean)
}

/**
 * 时间推进：已结识 NPC 的年龄随游戏天数同步增长。
 * 此前只有玩家 ageDays 会走，NPC 年龄永远停在结识那天（除非 AI 记得写 age_days）。
 * 未知年龄（null）保持未知，不凭空生成。
 * @returns {number} 受影响的人数
 */
export function advanceFriendDays(S, days) {
  const d = Math.round(Number(days) || 0)
  if (!S || !d) return 0
  let n = 0
  for (const f of S.friends || []) {
    if (!f) continue
    // AI 未写 age_days 时以玩家当前年龄补齐：否则该 NPC 会永远不变老
    if (f.ageDays == null) f.ageDays = Math.max(0, Number(S.ageDays) || 0)
    f.ageDays = Math.max(0, Math.round(Number(f.ageDays) || 0) + d)
    n++
  }
  // 道途消退：超 40 年未再循此道则移除（时间推进的统一入口）
  decayDao(S)
  return n
}

/* ————————————————— 人生线 —————————————————
 * 同伴一生会经历若干「人生大事」（报恩/寻仇/夺宝/婚配/心魔），一生最多 8 件。
 * 设计要点：
 * 1. 按「人生节点」触发（每 5 年一个），不按回合 —— 因为 AI 单回合可能只推进 5 天，
 *    也可能直接跳 10 年（CHANGE_CAPS.age_days = 3650）。
 * 2. 单回合最多触发 1 件，避免 AI 跳跃时连爆。
 * 3. 只生成本地骨架（类型 + 标题 + 结果），细节交给正常回合的 AI 演绎，
 *    零额外调用成本，且内容自然融入剧情。
 */
const LIFE_NODE_YEARS = 5
const LIFE_MAX = 8
const LIFE_CHANCE = 0.35
const LIFE_TYPES = ['报恩', '寻仇', '夺宝', '婚配', '心魔']

function lifeTitle(f, type) {
  const n = String((f && f.name) || '故人')
  if (type === '报恩') return n + '来报旧恩'
  if (type === '寻仇') return n + '寻仇上门'
  if (type === '夺宝') return n + '为一件旧物与你相争'
  if (type === '婚配') return n + '提起婚配之事'
  if (type === '心魔') return n + '为心魔所扰'
  return n + '的人生变故'
}

function lifeResult(f, type) {
  const favor = Number(f && f.favor) || 0
  if (type === '报恩') return favor >= 60 ? '他带着厚礼登门，愿意为你效力' : '他记着旧情，寻了个由头送上些东西'
  if (type === '寻仇') return (f && (f.grudges || []).length) ? '他翻出旧怨，当面要一个说法' : '他不明来由地记恨上了你'
  if (type === '夺宝') return '他看中你手上的一件东西，出价极高'
  if (type === '婚配') return favor >= 80 ? '他主动提亲，诚意十足' : '他试探着提起这件事'
  if (type === '心魔') return '他近来修为停滞，夜里常恍惚自语'
  return '发生了些变故'
}

function pickLifeType(f) {
  const favor = Number(f && f.favor) || 0
  const hasGrudge = !!((f && f.grudges) && f.grudges.length)
  const pool = []
  if (hasGrudge) pool.push(['寻仇', 3])
  if (favor >= 30) pool.push(['报恩', 2])
  if (!f.married && favor >= 55) pool.push(['婚配', 2])
  pool.push(['夺宝', 1], ['心魔', 1])
  const total = pool.reduce((a, x) => a + x[1], 0)
  let r = Math.random() * total
  for (const [t, w] of pool) {
    r -= w
    if (r <= 0) return t
  }
  return LIFE_TYPES[0]
}

/**
 * 人生线触发：在三个时间来源（AI / 旅行 / 物品）之后统一调用。
 * @param {object} S 存档
 * @param {number} deltaDays 本回合推进的天数（用于计算跨过的节点）
 * @returns {Array<{friend:string,type:string,title:string,result:string,y:number}>} 本回合触发的事件
 */
export function maybeTriggerLifeEvents(S, deltaDays) {
  if (!S || !Array.isArray(S.friends)) return []
  const d = Math.round(Number(deltaDays) || 0)
  if (!d) return []
  const triggered = []

  for (const f of S.friends) {
    if (!f || f.removed) continue
    if (f.ageDays == null) f.ageDays = Math.max(0, Number(S.ageDays) || 0)
    if (!Array.isArray(f.life)) f.life = []
    if (f.life.length >= LIFE_MAX) continue

    const ageY = Math.floor((Number(f.ageDays) || 0) / 360)
    const nodeNow = Math.floor(ageY / LIFE_NODE_YEARS)

    // 首次：只记录当前节点，留一个观察期，不立即触发
    if (f._lifeNode == null) {
      f._lifeNode = nodeNow
      continue
    }
    if (nodeNow <= f._lifeNode) continue
    f._lifeNode = nodeNow

    // 连续两次判定落空则保底（避免长期没有任何人生事件）
    f._lifeMiss = (Number(f._lifeMiss) || 0) + 1
    const guarantee = f.life.length === 0 && f._lifeMiss >= 2
    if (!guarantee && Math.random() >= LIFE_CHANCE) continue
    f._lifeMiss = 0

    if (triggered.length >= 1) continue // 单回合最多 1 件

    const type = pickLifeType(f)
    const ev = {
      y: ageY,
      t: type,
      title: lifeTitle(f, type),
      result: lifeResult(f, type)
    }
    f.life.push(ev)
    if (f.life.length > LIFE_MAX) f.life = f.life.slice(-LIFE_MAX)
    triggered.push({ friend: f.name, type, title: ev.title, result: ev.result, y: ageY })
  }
  return triggered
}

export function buildNpcIndex(S) {
  const idx = new Map()
  if (!S) return idx
  const add = (name, card) => {
    const n = String(name || '').trim()
    if (!n || n.length < 2) return
    const key = n.toLowerCase()
    if (!idx.has(key)) idx.set(key, card)
  }
  for (const f of S.friends || []) {
    if (f && f.removed) continue // 玩家手动移出名录的 NPC 不再进索引
    add(f.name, {
      kind: 'friend',
      name: f.name,
      realm: f.realm || '',
      power: f.power != null ? f.power : null,
      gender: f.gender || '',
      ageDays: f.ageDays,
      favor: f.favor || 0,
      married: f.married || null,
      intro: f.intro || '',
      mem: f.mem || '',
      at: friendLocName(S, f.name),
      relations: normRelations(f.relations),
      grudges: normGrudges(f.grudges),
      recent: friendRecentLines(f, 4)
    })
  }
  for (const loc of S.map || []) {
    for (const p of loc.people || []) {
      if (!p || !p.name) continue
      add(p.name, {
        kind: 'scene_npc',
        name: p.name,
        realm: p.realm || '',
        power: p.power != null ? p.power : null,
        gender: p.gender || '',
        intro: p.intro || '',
        at: loc.name,
        world: loc.world || '',
        favor: null,
        mem: '',
        relations: normRelations(p.relations),
        grudges: normGrudges(p.grudges),
        recent: []
      })
    }
    for (const b of loc.beasts || []) {
      if (!b || !b.name) continue
      add(b.name, {
        kind: 'beast',
        name: b.name,
        realm: b.realm || '',
        power: b.power != null ? b.power : null,
        intro: b.drops ? `掉落：${b.drops}` : '',
        at: loc.name,
        world: loc.world || '',
        favor: null,
        mem: '',
        recent: []
      })
    }
  }
  return idx
}

function friendLocName(S, name) {
  for (const l of S.map || []) {
    if ((l.people || []).some(p => p && p.name === name)) return l.name
  }
  return null
}

/** 关系网：[{ to, rel, note }] */
export function normRelations(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const r of list) {
    if (!r) continue
    if (typeof r === 'string') {
      out.push({ to: r, rel: '相关', note: '' })
      continue
    }
    const to = String(r.to || r.name || r.target || '').trim()
    if (!to) continue
    out.push({
      to,
      rel: String(r.rel || r.relation || r.type || '相关').slice(0, 12),
      note: String(r.note || r.desc || '').slice(0, 40)
    })
    if (out.length >= 12) break
  }
  return out
}

/** 恩怨：[{ to, kind: 恩|怨|仇|债, note }] */
export function normGrudges(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const g of list) {
    if (!g) continue
    if (typeof g === 'string') {
      out.push({ to: '', kind: '怨', note: g.slice(0, 40) })
      continue
    }
    const kindRaw = String(g.kind || g.type || g.grudge || '怨')
    const kind = /恩/.test(kindRaw) ? '恩' : /仇/.test(kindRaw) ? '仇' : /债/.test(kindRaw) ? '债' : '怨'
    out.push({
      to: String(g.to || g.name || g.target || '').trim(),
      kind,
      note: String(g.note || g.desc || g.reason || '').slice(0, 40)
    })
    if (out.length >= 8) break
  }
  return out
}

/** 反向同步：A 挂了对 B 的关系时，B 若可知则补一条回指 */
export function syncReverseRelations(S, name, relations, grudges) {
  if (!S || !name) return
  const targetName = String(name)
  const upsert = (list, item, max) => {
    const arr = Array.isArray(list) ? list.slice() : []
    const kindKey = item.kind || ''
    const relKey = item.rel || ''
    const i = arr.findIndex(x => {
      if (!x || x.to !== item.to) return false
      return (x.kind || '') === kindKey && (x.rel || '') === relKey
    })
    if (i >= 0) arr[i] = Object.assign({}, arr[i], item)
    else arr.push(item)
    return arr.slice(0, max)
  }

  const applyToFriend = (friendName, rel, grd) => {
    const f = (S.friends || []).find(x => x.name === friendName)
    if (!f) return false
    if (rel) f.relations = upsert(f.relations, rel, 12)
    if (grd) f.grudges = upsert(f.grudges, grd, 8)
    return true
  }

  for (const r of relations || []) {
    if (!r || !r.to || r.to === targetName) continue
    const rel = { to: targetName, rel: r.rel || '相关', note: r.note || '' }
    if (!applyToFriend(r.to, rel, null)) {
      // 场景 NPC 可能也认识
      for (const loc of S.map || []) {
        const p = (loc.people || []).find(x => x.name === r.to)
        if (p) {
          p.relations = upsert(p.relations, rel, 12)
          break
        }
      }
    }
  }
  for (const g of grudges || []) {
    if (!g || !g.to || g.to === targetName) continue
    const kind = g.kind || '怨'
    // 恩怨不对称：怨/仇 对方记反向（怨则对方也怨上你；恩则对方记恩）
    const backKind = kind === '恩' ? '恩' : kind === '债' ? '债' : '怨'
    const grd = { to: targetName, kind: backKind, note: g.note || '' }
    if (!applyToFriend(g.to, null, grd)) {
      for (const loc of S.map || []) {
        const p = (loc.people || []).find(x => x.name === g.to)
        if (p) {
          p.grudges = upsert(p.grudges, grd, 8)
          break
        }
      }
    }
  }
}

/** 界面用：某人的关系摘要行 */
export function relationLines(card) {
  const lines = []
  for (const r of (card && card.relations) || []) {
    if (!r) continue
    lines.push(`🤝 ${r.to} · ${r.rel || '相关'}${r.note ? ' — ' + r.note : ''}`)
  }
  for (const g of (card && card.grudges) || []) {
    if (!g) continue
    const icon = g.kind === '恩' ? '💚' : g.kind === '债' ? '📜' : g.kind === '仇' ? '⚔️' : '⚡'
    lines.push(`${icon} ${g.to || '（未指名）'} · ${g.kind || '怨'}${g.note ? ' — ' + g.note : ''}`)
  }
  return lines
}

/** 文本里挑出已知名字（长名优先，避免短名误匹配） */
export function matchNpcNames(text, index) {
  const s = String(text || '')
  if (!s || !index || !index.size) return []
  const hits = []
  const keys = [...index.keys()].sort((a, b) => b.length - a.length)
  let rest = s
  for (const key of keys) {
    const name = index.get(key).name
    if (!name) continue
    if (rest.includes(name) || rest.toLowerCase().includes(key)) {
      hits.push(name)
      // 去掉已命中片段，减少「张小明」吃掉「张三」类干扰
      rest = rest.split(name).join(' ')
    }
    if (hits.length >= 8) break
  }
  return hits
}

/** 把命中卡片压成提示词块 */
export function focusNpcBlock(index, names) {
  const list = []
  for (const n of names || []) {
    const card = index.get(String(n || '').toLowerCase())
    if (card && !list.some(x => x.name === card.name)) list.push(card)
    if (list.length >= 8) break
  }
  if (!list.length) return ''
  return `【相关人物档案】（按需注入，说话做事要与这些人设一致）
${list.map(c => {
    const bits = []
    bits.push(`- ${c.name}`)
    if (c.realm) bits.push(`档位：${c.realm}`)
    if (c.power != null) bits.push(`战力：${c.power}`)
    if (c.gender) bits.push(`性别：${c.gender}`)
    if (c.ageDays != null) bits.push(`年龄：${ageLabel(c.ageDays)}`)
    if (c.favor != null) bits.push(`好感：${c.favor}`)
    if (c.married) bits.push('关系：伴侣')
    if (c.at) bits.push(`出没：${c.at}`)
    if (c.intro) bits.push(`人设：${c.intro}`)
    if (c.mem) bits.push(`长期记忆：${c.mem}`)
    if (c.relations && c.relations.length) {
      bits.push('关系网：' + c.relations.map(r => `${r.to}（${r.rel}${r.note ? '·' + r.note : ''}）`).join('、'))
    }
    if (c.grudges && c.grudges.length) {
      bits.push('恩怨：' + c.grudges.map(g => `${g.to ? g.to + '·' : ''}${g.kind}${g.note ? '·' + g.note : ''}`).join('、'))
    }
    if (c.recent && c.recent.length) {
      bits.push(`近况：${c.recent.map(h => typeof h === 'string' ? h : (h && h.text) || '').filter(Boolean).join('；')}`)
    }
    return bits.join(' · ')
  }).join('\n')}`
}

/**
 * 生成提示词用：当前场景人 + 点名命中
 * @param {object} S 存档
 * @param {string[]} texts 用于扫名字的文本（玩家输入/事件目标等）
 */
export function npcFocusFromTexts(S, texts) {
  const index = buildNpcIndex(S)
  const blob = (texts || []).filter(Boolean).join('\n')
  const names = matchNpcNames(blob, index)
  // 当前场景 people 本身已在 locState；这里只补「不在现场但被点名」的
  const cur = curPeopleNames(S)
  const focusNames = names.filter(n => !cur.includes(n))
  const block = focusNpcBlock(index, names) // 全量命中（含现场，档案更完整）
  return { index, names, focusNames, block }
}

function curPeopleNames(S) {
  const loc = (S && S.map && S.map.find(l => l.id === S.currentLoc)) || (S && S.map && S.map[0])
  return ((loc && loc.people) || []).map(p => p && p.name).filter(Boolean)
}


export const REL_TYPES = ['熟人', '伙伴', '恩师', '弟子', '仇人', '挚友']

export function normalizeRelType(x) {
  const s = String(x || '')
  if (REL_TYPES.includes(s)) return s
  if (/师|师尊|恩师/.test(s)) return '恩师'
  if (/徒|弟子/.test(s)) return '弟子'
  if (/仇|敌|恨/.test(s)) return '仇人'
  if (/挚|密友|爱人/.test(s)) return '挚友'
  if (/伙|同伴|队友/.test(s)) return '伙伴'
  return '熟人'
}
