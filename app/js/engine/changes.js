// 应用 AI 返回的 changes JSON
import { addItem, removeItem, normalizeType } from './inventory.js'
import { applyNewLocations, applyModifyLocations, applyRemoveLocations, moveByName, gateReason } from './map.js'
import { fmtNum, ageLabel, normalizeMoney } from './util.js'
export { normalizeMoney }
import { packOf, tierLabel } from './progression.js'
import { syncReverseRelations } from './npc-memory.js'
import { forceDivorce, syncFavorToRelations } from './marriage.js'
import { normalizeRelType, addFriendHistory, advanceFriendDays, maybeTriggerLifeEvents } from './npc-memory.js'
import { applyDaoField } from './dao.js'
import { addLegacy, claimLegacy } from './legacy.js'
import { applyQuestChanges } from './quests.js'
import { normalizeUseEffect } from './worldpack.js'
import { syncPartyTo } from './party.js'

/** friends 文本字段截断（防 AI 刷爆存档/提示词） */
const FRIEND_TEXT_CAPS = { realm: 24, intro: 200, mem: 300 }
const normText = (v, max) => String(v == null ? '' : v).slice(0, max)
/** gender 只收敛到 '男' / '女' / '' 三值 */
const normGender = (g) => (g === '女' ? '女' : g === '男' ? '男' : '')

/** 单轮熔断：防 AI 刷爆数值 */
export const CHANGE_CAPS = {
  age_days: 3650,
  money_abs: 10_000_000,
  progress_abs: 5_000_000,
  item_count: 99,
  add_items: 10,
  remove_items: 10,
  major_events: 8,
  small_events: 12,
  friends: 6,
  new_locations: 6,
  modify_locations: 10,
  favor_abs: 80,
  skill_abs: 200,
  power_abs: 1_000_000,
  faction_rep_abs: 500,
  // 存档总量上限（防长存档无限膨胀；超出按「保留最重要」淘汰）
  // 背包上限在 inventory.js 的 MAX_INVENTORY（避免跨模块循环依赖）
  max_friends: 60
}

function capAbs(v, lim) {
  const n = Number(v) || 0
  if (n > lim) return lim
  if (n < -lim) return -lim
  return n
}

/**
 * NPC 重名处理：同名时加序号后缀（李明 → 李明·二 → 李明·三）。
 * 只对「新创建」生效；已存在同名条目会走「更新」分支，不在此列。
 */
export function uniqueNpcName(S, rawName) {
  // 注意：normText 只截断不 trim，这里必须自己 trim，否则「  李明  」会变成独立名字
  const base = String(rawName == null ? '' : rawName).trim().slice(0, FRIEND_TEXT_CAPS.realm)
  if (!base) return ''
  const names = new Set((S.friends || []).filter(Boolean).map(x => String(x.name || '')))
  // 同时避开地图上的常驻人物，防止与场景 NPC 撞名
  for (const loc of (S.map || [])) {
    for (const p of (loc && loc.people) || []) {
      if (p && p.name) names.add(String(p.name))
    }
  }
  if (!names.has(base)) return base
  const CN = ['二', '三', '四', '五', '六', '七', '八', '九', '十']
  for (let i = 0; i < CN.length; i++) {
    const cand = base + '·' + CN[i]
    if (!names.has(cand)) return cand
  }
  // 兜底：数字后缀
  for (let i = 2; i < 99; i++) {
    const cand = base + '·' + i
    if (!names.has(cand)) return cand
  }
  return base + '·' + Date.now() % 1000
}

function capCount(v, lim) {
  const n = Math.round(Number(v) || 0)
  return Math.max(0, Math.min(lim, n))
}

/** 好友保留优先级：已婚/同行 > 好感高 > 新认识（索引大者略优先） */
function friendKeepScore(f, i) {
  return (f && f.married ? 1000 : 0)
    + (f && f.party ? 100 : 0)
    + Math.max(0, Math.min(80, Number(f && f.favor) || 0))
    + i * 0.001
}

/**
 * add_items 落库白名单：逐字段构建对象（绝不 Object.assign(raw)），防 __proto__/constructor/prototype 键污染。
 * 仅保留 {name, desc, count, type, grade, realm_index, price, use_effect}。
 */
function normAddItem(raw, pack) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const name = String(raw.name == null ? '' : raw.name).trim().slice(0, 24)
  if (!name) return null
  const it = {
    name,
    desc: String(raw.desc == null ? '' : raw.desc).slice(0, 80),
    count: capCount(raw.count || 1, CHANGE_CAPS.item_count),
    type: normalizeType(raw.type)
  }
  if (raw.grade != null && String(raw.grade) !== '') it.grade = String(raw.grade).slice(0, 12)
  if (raw.realm_index != null) {
    const ri = Number(raw.realm_index)
    const maxIdx = ((pack && pack.tiers) || []).length - 1
    if (Number.isFinite(ri) && maxIdx >= 0) it.realm_index = Math.max(0, Math.min(maxIdx, Math.round(ri)))
  }
  if (raw.price != null) {
    const p = Number(raw.price)
    if (Number.isFinite(p)) it.price = Math.max(0, Math.round(p))
  }
  // use_effect 只接受 worldpack 白名单归一结果（type 白名单 + |value| ≤ 1e6）
  const ue = normalizeUseEffect(raw.use_effect)
  if (ue) it.use_effect = ue
  return it
}

/**
 * @returns {{major:string[], minor:string[]}} 弹窗用变更摘要
 */
export function applyChanges(S, ch, hooks = {}) {
  const major = []
  const minor = []
  if (!ch || typeof ch !== 'object') return { major, minor }
  if (!Array.isArray(S.bigEvents)) S.bigEvents = []
  if (!Array.isArray(S.smallEvents)) S.smallEvents = []
  if (!Array.isArray(S.friends)) S.friends = []
  if (!Array.isArray(S.inventory)) S.inventory = []
  if (!Array.isArray(S.quests)) S.quests = []
  if (!S.money || typeof S.money !== 'object') S.money = { main: 0, mid: 0, high: 0 }

  const pack = packOf(S)
  const moneyName = (slot) => (pack.lexicon.money && pack.lexicon.money[slot]) || '货币'
  const progName = pack.lexicon.progress || '进度'

  if (ch.age_days) {
    const d = Math.round(capAbs(Number(ch.age_days) || 0, CHANGE_CAPS.age_days))
    if (d) {
      const _beforeAge = Number(S.ageDays) || 0
      S.ageDays = Math.max(0, _beforeAge + d)
      const _deltaAge = S.ageDays - _beforeAge
      advanceFriendDays(S, _deltaAge) // 同伴/已结识 NPC 一起变老（含 ageDays 补齐）
      for (const ev of maybeTriggerLifeEvents(S, _deltaAge)) minor.push(`人生 · ${ev.title}`)
      minor.push(`年龄 ${_deltaAge > 0 ? '+' : ''}${_deltaAge} 天`)
    }
  }

  // 跨世界残留：AI 可声明新的因果，或认领一条已有残留
  if (ch.legacy != null) {
    const items = Array.isArray(ch.legacy) ? ch.legacy : [ch.legacy]
    for (const raw of items) {
      const it = addLegacy(S, typeof raw === 'string' ? { text: raw } : raw)
      if (it) minor.push(`因果 · ${it.type}`)
    }
  }
  if (ch.legacy_trigger != null) {
    const claimed = claimLegacy(S, typeof ch.legacy_trigger === 'string' ? ch.legacy_trigger : (ch.legacy_trigger && ch.legacy_trigger.text))
    if (claimed) minor.push(`因果已了 · ${claimed.text}`)
  }

  // 道途：AI 声明玩家行为契合某理念时开启/延续（超 40 年不循则消退）
  if (ch.dao != null || ch.daos != null) {
    for (const d of applyDaoField(S, ch.dao != null ? ch.dao : ch.daos)) {
      minor.push(`道途 · ${d.name}（${d.years} 年）`)
    }
  }



  // 货币：只认标准字段
  const moneyAdd = [
    ['main', ['money_main']],
    ['mid', ['money_mid']],
    ['high', ['money_high']],
    ['peak', ['money_peak']]
  ]
  for (const [slot, keys] of moneyAdd) {
    for (const k of keys) {
      if (ch[k] != null) {
        const v = Math.round(capAbs(Number(ch[k]) || 0, CHANGE_CAPS.money_abs))
        if (v) {
          const next = (S.money[slot] || 0) + v
          // 货币不为负；扣超持有则扣到 0
          if (next < 0) {
            const actual = -(S.money[slot] || 0)
            S.money[slot] = 0
            if (actual) minor.push(`${moneyName(slot)} ${fmtNum(actual)}`)
            normalizeMoney(S)
          } else {
            S.money[slot] = next
            normalizeMoney(S)
            minor.push(`${moneyName(slot)} ${v > 0 ? '+' : ''}${fmtNum(v)}`)
          }
        }
        break
      }
    }
  }

  if (ch.cultivation != null || ch.progress != null) {
    const v = capAbs(Number(ch.cultivation != null ? ch.cultivation : ch.progress) || 0, CHANGE_CAPS.progress_abs)
    if (v) {
      S.progress = Math.max(0, S.progress + v)
      minor.push(`${progName} ${v > 0 ? '+' : ''}${fmtNum(v)}`)
    }
  }

  if (Array.isArray(ch.add_items)) {
    for (const raw of ch.add_items.slice(0, CHANGE_CAPS.add_items)) {
      const it = normAddItem(raw, pack)
      if (!it) continue
      addItem(S, it, it.count)
      major.push(`获得 ${it.name}×${it.count}`)
    }
  }

  if (Array.isArray(ch.remove_items)) {
    for (const raw of ch.remove_items.slice(0, CHANGE_CAPS.remove_items)) {
      if (!raw || !raw.name) continue
      const n = capCount(raw.count || 1, CHANGE_CAPS.item_count)
      if (removeItem(S, raw, n)) {
        minor.push(`失去 ${raw.name}${n > 1 ? '×' + n : ''}`)
      }
    }
  }

  if (Array.isArray(ch.major_events)) {
    for (const e of ch.major_events.slice(0, CHANGE_CAPS.major_events)) {
      if (!e) continue
      S.bigEvents.push({ age: ageLabel(S.ageDays), text: String(e).slice(0, 200) })
      major.push(String(e).slice(0, 120))
    }
    if (S.bigEvents.length > 200) S.bigEvents = S.bigEvents.slice(-200)
  }
  if (Array.isArray(ch.small_events)) {
    for (const e of ch.small_events.slice(0, CHANGE_CAPS.small_events)) {
      if (!e) continue
      S.smallEvents.push({ age: ageLabel(S.ageDays), text: String(e).slice(0, 200) })
      minor.push(String(e).slice(0, 120))
    }
    if (S.smallEvents.length > 200) S.smallEvents = S.smallEvents.slice(-200)
  }
  // 兼容 major_event / small_event 单数（与复数同口径：文本截断防刷屏）
  if (ch.major_event) {
    S.bigEvents.push({ age: ageLabel(S.ageDays), text: String(ch.major_event).slice(0, 200) })
    major.push(String(ch.major_event).slice(0, 120))
    if (S.bigEvents.length > 200) S.bigEvents = S.bigEvents.slice(-200)
  }
  if (ch.small_event) {
    S.smallEvents.push({ age: ageLabel(S.ageDays), text: String(ch.small_event).slice(0, 200) })
    minor.push(String(ch.small_event).slice(0, 120))
    if (S.smallEvents.length > 200) S.smallEvents = S.smallEvents.slice(-200)
  }

  if (ch.skills && typeof ch.skills === 'object') {
    for (const [k, v] of Object.entries(ch.skills)) {
      const key = skillKeyFor(S, pack, k)
      if (!key) continue
      const d = Math.round(capAbs(Number(v) || 0, CHANGE_CAPS.skill_abs))
      if (d) {
        S.skills[key] = Math.max(0, (S.skills[key] || 0) + d)
        const sk = pack.skills.find(x => x.id === key)
        minor.push(`${sk ? sk.name : k} +${d}`)
      }
    }
  }

  if (Array.isArray(ch.friends)) {
    for (const raw of ch.friends.slice(0, CHANGE_CAPS.friends)) {
      if (!raw || !raw.name) continue
      let f = S.friends.find(x => x.name === raw.name)
      const rankStr = normText(raw.realm || raw.rank || tierLabel(S), FRIEND_TEXT_CAPS.realm)
      if (!f) {
        // 新创建：重名自动加后缀（避免「同一个人在不同事件里身份不一致」）
        const uniq = uniqueNpcName(S, raw.name)
        f = {
          name: uniq,
          realm: rankStr,
          gender: normGender(raw.gender),
          ageDays: raw.age_days != null ? Math.max(0, Math.round(Number(raw.age_days) || 0))
            : (raw.ageDays != null ? Math.max(0, Math.round(Number(raw.ageDays) || 0)) : null),
          power: Math.abs(Math.round(Number(raw.power) || 0)) > CHANGE_CAPS.power_abs ? CHANGE_CAPS.power_abs : Math.abs(Math.round(Number(raw.power) || 0)),
          intro: normText(raw.intro, FRIEND_TEXT_CAPS.intro),
          mem: normText(raw.mem, FRIEND_TEXT_CAPS.mem),
          favor: 0,
          lastDay: '',
          talkCount: 0,
          history: [],
          married: null,
          relType: normalizeRelType(raw.relType || raw.relation_type),
          grudges: normGList(raw.grudges),
          relations: normRelList(raw.relations)
        }
        S.friends.push(f)
        major.push(`结识 ${f.name}`)
      } else {
        if (raw.realm || raw.rank) f.realm = normText(raw.realm || raw.rank, FRIEND_TEXT_CAPS.realm)
        if (raw.power != null) f.power = Math.abs(Math.round(capAbs(Number(raw.power) || f.power, CHANGE_CAPS.power_abs)))
        if (raw.intro) f.intro = normText(raw.intro, FRIEND_TEXT_CAPS.intro)
        if (raw.mem) {
          const nextMem = normText(raw.mem, FRIEND_TEXT_CAPS.mem)
          // 记忆更新记进「近期交谈」，否则该字段永远是空的（提示词里那栏取不到内容）
          if (nextMem && nextMem !== f.mem) addFriendHistory(f, nextMem)
          f.mem = nextMem
        }
        if (raw.gender) f.gender = normGender(raw.gender)
        if (raw.age_days != null || raw.ageDays != null) {
          f.ageDays = Math.max(0, Math.round(Number(raw.age_days != null ? raw.age_days : raw.ageDays) || 0))
        }
        if (raw.relType || raw.relation_type) {
          f.relType = normalizeRelType(raw.relType || raw.relation_type)
          if (f.relType === '仇人' && !(f.grudges || []).length) {
            f.grudges = f.grudges || []
            f.grudges.push({ to: '玩家', kind: '怨', note: '敌对关系' })
          }
        }
        if (raw.relations != null) f.relations = mergeRelList(f.relations, raw.relations)
        if (raw.grudges != null) f.grudges = mergeGList(f.grudges, raw.grudges)
      }
      // AI 不得直写 married 绕过求婚规则；仅允许「已成婚叙事」写入或解除
      if (raw.married !== undefined) {
        const want = raw.married === 'wife' || raw.married === 'husband' ? raw.married : null
        if (want && !f.married) {
          // 叙事已写明成婚才接受；不强制抬好感（避免伪造 canPropose 条件）
          const narrSaidMarry = /结为|成婚|成亲|大婚|喜结|伴侣|道侣|眷侣|wife|husband|married/i.test(String(raw.mem || '') + String(raw.intro || ''))
          if (narrSaidMarry || (Number(f.favor) || 0) >= 50) {
            f.married = want
            if (!f.mem || !/结为|伴侣|道侣|眷侣|成婚/.test(f.mem)) {
              f.mem = f.mem ? (f.mem + '；与你结为伴侣。') : '与你结为伴侣。'
            }
            minor.push(`${f.name} 成为伴侣`)
          }
          // 条件不满足则忽略，不写成已婚
        } else if (!want && f.married) {
          forceDivorce(S, f)
          minor.push(`与${f.name}解除关系`)
        }
      }
      // 同步配偶列表（含清空）
      S.spouses = (S.friends || []).filter(x => x && x.married).map(x => x.name)
      // 双向关系回写
      try {
        syncReverseRelations(S, f.name, f.relations, f.grudges)
      } catch (e) { /* ignore */ }
      if (raw.favor != null) {
        const d = Math.round(capAbs(Number(raw.favor) || 0, CHANGE_CAPS.favor_abs))
        f.favor = (f.favor || 0) + d
        if (d) minor.push(`${f.name} 好感 ${d > 0 ? '+' : ''}${d}`)
        syncFavorToRelations(f)
      }
      if (Array.isArray(f.history) && f.history.length > 50) {
        f.history = f.history.slice(-50)
      }
    }
  }

  // 总量上限：超出时按保留优先级淘汰（配偶/同行者不会被淘汰）
  if (Array.isArray(S.friends) && S.friends.length > CHANGE_CAPS.max_friends) {
    S.friends = S.friends
      .map((f, i) => ({ f, i, score: friendKeepScore(f, i) }))
      .sort((a, b) => (b.score - a.score) || (b.i - a.i))
      .slice(0, CHANGE_CAPS.max_friends)
      .sort((a, b) => a.i - b.i)
      .map(x => x.f)
    S.spouses = (S.friends || []).filter(x => x && x.married).map(x => x.name)
  }

  if (Array.isArray(ch.remove_friends)) {
    for (const n of ch.remove_friends.slice(0, 8)) {
      const gone = S.friends.filter(f => f.name === n)
      gone.forEach(f => {
        if (f.married) {
          forceDivorce(S, f)
          minor.push(`与${f.name}解除关系`)
        }
      })
      S.friends = S.friends.filter(f => f.name !== n)
    }
  }

  const beforeLoc = S.currentLoc
  applyNewLocations(S, ch.new_locations)
  applyModifyLocations(S, ch.modify_locations)
  applyRemoveLocations(S, ch.remove_locations, pack)
  if (ch.move_to) {
    const t = S.map.find(l => l.name === String(ch.move_to))
    const c = S.map.find(l => l.id === S.currentLoc) || S.map[0]
    const gate = t ? gateReason(S, c || {}, t) : '没有这个地方'
    if (!gate) moveByName(S, String(ch.move_to))
    else if (String(gate) !== '没有这个地方') minor.push(String(gate))
  } else {
    // AI 未写 move_to 但正文已在新地点：自动落位
    const narr = String(S.lastEventText || '')
    for (const l of S.map) {
      if (l.id === beforeLoc) continue
      if (!narr.includes(l.name)) continue
      if (/来到|到了|身处|走进|踏入|抵达|已在/.test(narr) && narr.indexOf(l.name) > narr.length * 0.4) {
        const c = S.map.find(x => x.id === S.currentLoc) || S.map[0]
        const gate = gateReason(S, c || {}, l)
        if (!gate) { S.currentLoc = l.id; minor.push('已前往 ' + l.name); break }
      }
    }
  }

  // 同行者必须与玩家同场景：每轮对账一次（含上方移动/自动落位的结果）
  try { syncPartyTo(S, S.currentLoc) } catch (e) { /* ignore */ }

  if (ch.faction_rep != null) {
    const v = Math.round(capAbs(Number(ch.faction_rep) || 0, CHANGE_CAPS.faction_rep_abs))
    S.factionRep = (S.factionRep || 0) + v
    if (v) minor.push(`声望 ${v > 0 ? '+' : ''}${v}`)
  }

  // 不允许 AI 直接改等级
  if (ch.tierIndex != null || ch.realmIndex != null || ch.tier != null) {
    // 忽略
  }

  if (Array.isArray(ch.quests)) {
    const qres = applyQuestChanges(S, ch.quests)
    for (const t of qres.added) major.push(`接取委托「${t}」`)
    for (const t of qres.updated) {
      if (String(t).includes('→done')) major.push(`完成委托「${String(t).split('→')[0]}」`)
      else if (String(t).includes('→failed')) minor.push(`委托失败：${String(t).split('→')[0]}`)
      else minor.push(`委托更新：${t}`)
    }
  }

  return { major, minor }
}

function skillKeyFor(S, pack, k) {
  if (pack.skills.some(s => s.id === k)) return k
  const hit = pack.skills.find(s => s.name === k)
  return hit ? hit.id : null
}

// —— 「到手了吗」判定：正文提到 ≠ 已获得。没接受 / 只是许诺 / 还在征询的，一律不写成奖励 ——
/** 明确到手 */
const GIFT_ACCEPT_RE = /(?:收下|收了|接过|接受|拿到|获得|得到|收好|收进|揣|领受|笑纳|入怀|收入囊)/
/** 明确没到手（硬拒绝）：出现即倾向不算获得 */
const GIFT_REFUSE_HARD_RE = /(?:没接|没有接|未接|不接|没敢接|不肯收|拒收|没收下|没有收下|没有收|没有要|没要|拒绝|婉拒|谢绝|回绝|退回|退还|放回|没拿|没有拿|没伸手|未收|作罢|不为所动)/
/** 客套推辞（软）：仅当后文没有明确「收下」时才算拒绝（"推辞一番还是收了"要算获得） */
const GIFT_REFUSE_SOFT_RE = /(?:推辞|推却|推让|客套|你摇头|你摆手|连连摆手)/
/** 「还在征询/许诺/展示」：东西没给到手（命中分句判定；"若你赢了便送你""推到你面前"不算） */
const GIFT_OFFER_RE = /(?:若|如若|如果|只要|倘若|假使|要是)[^「“]{0,14}(?:送|给|塞|递|交|赠)|(?:明日|明天|改日|来日|下次|以后|日后)[^「“]{0,10}(?:送|给|塞|递|交|赠)|想(?:给|送|塞|交)|打算(?:给|送|塞|交)|待你|等你(?:回来|赢|胜|到|练成|突破)|要不要|要吗|可好|可要|收不收|任你(?:取|拿|选)|你说了算|推到你面前|递到你面前|放到你面前|放在你面前|摆在你面前|捧到你面前|(?:亮|取)出[^，。]{0,8}(?:给你看|示意|晃了晃)|吗[？?]|[？?]/
/** 上一分句是条件许诺 → 东西还没到手（窄集合，避免"等你半天"这类误伤） */
const GIFT_OFFER_PREV_RE = /(?:若|如若|如果|只要|倘若|假使|要是)[^「“]{0,14}(?:便|就|则|送|给|塞|递|交|赠)|想(?:给|送|塞|交)|打算(?:给|送|塞|交)|待你|等你(?:回来|赢|胜|到|练成|突破)/
/** 下一分句在征询意见 → 还没到手 */
const GIFT_OFFER_NEXT_RE = /(?:要不要|要吗|可好|收不收|任你(?:取|拿|选)|你说了算|好不好|你看如何|吗[？?]|[？?])/

function splitClauses(s) {
  const out = []
  const re = /[^，。！？；\n…]+[，。！？；\n…]*/g
  let m
  while ((m = re.exec(s))) out.push({ text: m[0], start: m.index })
  return out
}

/**
 * 「玩家确实到手了吗」：命中位置所在分句是提议/条件句、或当前/下一分句有拒绝线索 → false。
 * 宁可漏记（安全方向），不把「提到没给/没接受」的物品写成奖励。
 */
export function giftAcceptedAt(narrative, index) {
  const s = String(narrative || '')
  const clauses = splitClauses(s)
  if (!clauses.length) return true
  let ci = clauses.findIndex(c => index >= c.start && index < c.start + c.text.length)
  if (ci < 0) ci = 0
  const cur = clauses[ci].text
  const prev = clauses[ci - 1] ? clauses[ci - 1].text : ''
  const next = clauses[ci + 1] ? clauses[ci + 1].text : ''
  // 硬拒绝（本分句或下一分句）→ 没到手
  if (GIFT_REFUSE_HARD_RE.test(cur) || GIFT_REFUSE_HARD_RE.test(next)) return false
  // 明确「收下/接过」→ 到手（压过软推辞与上一分句的许诺）
  if (GIFT_ACCEPT_RE.test(cur)) return true
  // 条件许诺/还在征询/只是展示 → 没到手
  if (GIFT_OFFER_RE.test(cur)) return false
  if (GIFT_OFFER_PREV_RE.test(prev) && !GIFT_ACCEPT_RE.test(cur)) return false
  if (GIFT_OFFER_NEXT_RE.test(next)) return false
  // 软推辞且后文没有明确收下 → 按没到手处理（"推辞一番还是收了"会被上面 ACCEPT 放行）
  if (GIFT_REFUSE_SOFT_RE.test(cur) && !GIFT_ACCEPT_RE.test(next)) return false
  return true
}

/** 从正文里抽「被赠予且已到手」的物品名（书名号/引号优先） */
export function extractGiftNames(narrative) {
  const s = String(narrative || '')
  const names = []
  const push = (n, idx) => {
    if (!giftAcceptedAt(s, idx)) return
    const name = String(n || '').trim().replace(/[，。！？…~]+$/, '')
    if (!name || name.length < 2 || name.length > 20) return
    if (!names.includes(name)) names.push(name)
  }
  // 「旧猎道草图」塞给你 / 递给你「x」
  const re1 = /[「“]([^」”\n]{2,20})[」”]\s*(?:塞|递|交|给|塞进|扔|送)/g
  let m
  while ((m = re1.exec(s))) push(m[1], m.index)
  const re2 = /(?:塞|递|交|送|给)你(?:一|半|块|张|把|瓶)?[一-鿿]{0,3}?[「“]([^」”\n]{2,20})[」”]/g
  while ((m = re2.exec(s))) push(m[1], m.index)
  // 交给你一只木剑 / 塞给你一块黑面包
  const re3 = /(?:塞|递|交|送|给)你(?:一|半)?[个只块张把瓶副条盒粒枚]([一-鿿]{2,12})/g
  while ((m = re3.exec(s))) push(m[1], m.index)
  // 把「丹药」给你 / 将这瓶丹药赠与你 / 为师赠你一枚筑基丹
  const re4 = /(?:把|将)(?:这|那)?(?:瓶|枚|颗|粒|盒|袋)?([一-鿿]{2,12})(?:赠|送|递|塞)?(?:给|予)?你/g
  while ((m = re4.exec(s))) push(m[1], m.index)
  // 赠你一枚筑基丹 / 送你两瓶回元丹
  const re5 = /(?:赠|送|赏|赐)(?:给)?你(?:一|两|半)?[个只块张把瓶副条盒粒枚]?([一-鿿]{2,12})/g
  while ((m = re5.exec(s))) push(m[1], m.index)
  // 收下/接过 丹药 类：正文已写获得
  const re6 = /你(?:收下|接过|接过并收下|得到|获得|拿到)(?:了)?(?:这|那)?(?:瓶|枚|颗|粒|盒|袋)?([一-鿿]{2,12})/g
  while ((m = re6.exec(s))) push(m[1], m.index)
  return names.slice(0, 8)
}

/**
 * 正文写了赠送但 json 漏了 → 自动补 add_items；json 有正文无的保留（以 json 为准）。
 */
export function syncGiftsWithNarrative(changes, narrative) {
  if (!changes || typeof changes !== 'object') return changes
  const gifts = extractGiftNames(narrative)
  if (!gifts.length) return changes
  const have = new Set(
    (Array.isArray(changes.add_items) ? changes.add_items : [])
      .map(x => x && x.name && String(x.name))
      .filter(Boolean)
  )
  const add = gifts
    .filter(g => ![...have].some(n => n.includes(g) || g.includes(n)))
    .map(name => ({ name, count: 1, type: 'special', desc: '剧情赠与' }))
  if (!add.length) return changes
  const list = Array.isArray(changes.add_items) ? changes.add_items.slice() : []
  for (const item of add) {
    if (list.length >= 10) break
    list.push(item)
  }
  changes.add_items = list
  return changes
}

function normRelList(list) {
  if (!Array.isArray(list)) return []
  return list.slice(0, 12).map(r => {
    if (!r) return null
    if (typeof r === 'string') return { to: String(r), rel: '相关', note: '' }
    return {
      to: String(r.to || r.name || r.target || ''),
      rel: String(r.rel || r.relation || r.type || '相关').slice(0, 12),
      note: String(r.note || r.desc || '').slice(0, 40)
    }
  }).filter(r => r && r.to)
}

function normGList(list) {
  if (!Array.isArray(list)) return []
  return list.slice(0, 8).map(g => {
    if (!g) return null
    if (typeof g === 'string') return { to: '', kind: '怨', note: String(g).slice(0, 40) }
    const kindRaw = String(g.kind || g.type || '怨')
    const kind = /恩/.test(kindRaw) ? '恩' : /仇/.test(kindRaw) ? '仇' : /债/.test(kindRaw) ? '债' : '怨'
    return {
      to: String(g.to || g.name || g.target || ''),
      kind,
      note: String(g.note || g.desc || g.reason || '').slice(0, 40)
    }
  }).filter(Boolean)
}

function mergeRelList(oldList, raw) {
  const base = Array.isArray(oldList) ? oldList.slice() : []
  const add = normRelList(raw)
  for (const r of add) {
    const i = base.findIndex(x => x.to === r.to)
    if (i >= 0) base[i] = r
    else base.push(r)
  }
  return base.slice(0, 12)
}

function mergeGList(oldList, raw) {
  const base = Array.isArray(oldList) ? oldList.slice() : []
  const add = normGList(raw)
  for (const g of add) {
    const i = base.findIndex(x => x.to === g.to && x.kind === g.kind)
    if (i >= 0) base[i] = g
    else base.push(g)
  }
  return base.slice(0, 8)
}
