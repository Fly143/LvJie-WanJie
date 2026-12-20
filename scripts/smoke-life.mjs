// 人生线 回归测试
// 覆盖：按人生节点触发（非按回合）、首次调用只记录、单回合最多 1 件、一生上限 8、
//       连续落空保底、ageDays 补齐、三个时间来源联动、removed 跳过、提示词注入
import { pathToFileURL } from 'url'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const base = pathToFileURL(path.join(__dirname, '..', 'app', 'js')).href

const store = new Map()
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
}

const { maybeTriggerLifeEvents, advanceFriendDays } = await import(base + '/engine/npc-memory.js')
const { applyChanges } = await import(base + '/engine/changes.js')
const { travel, gateReason, curLoc } = await import(base + '/engine/map.js')
const { useDirectItem } = await import(base + '/engine/inventory.js')
const { buildSystemPrompt } = await import(base + '/engine/prompt.js')
const { newGame } = await import(base + '/engine/state.js')
const { listPacks } = await import(base + '/worldviews/index.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

const Y = 360            // 1 岁 = 360 天
const NODE = 5 * Y       // 5 年一个节点
const BASE = newGame('测试者', listPacks()[0].id)

function makeS(over = {}) {
  const S = JSON.parse(JSON.stringify(BASE))
  S.ageDays = 10 * Y
  S.friends = [
    { name: '甲某', realm: '筑基', favor: 50, ageDays: 10 * Y, life: [], relations: [], grudges: [], history: [] },
    { name: '乙某', realm: '金丹', favor: 20, ageDays: 10 * Y, life: [], relations: [], grudges: [], history: [] }
  ]
  return Object.assign(S, over)
}

/** 初始化 _lifeNode（首次调用只记录，不触发） */
function initLife(S) { maybeTriggerLifeEvents(S, 1) }

// —— 1. 首次调用只记录节点，不触发 ——
{
  const S = makeS()
  const r = maybeTriggerLifeEvents(S, 1)
  ok(r.length === 0, '首次调用不触发')
  ok(S.friends[0]._lifeNode != null, '首次调用记录 _lifeNode', 'got ' + S.friends[0]._lifeNode)
  ok(S.friends[0].life.length === 0, 'life 仍为空')
}

// —— 2. 未跨节点不触发 ——
{
  const S = makeS()
  initLife(S)
  const r = maybeTriggerLifeEvents(S, 100)
  ok(r.length === 0, '未跨 5 年节点不触发')
}

// —— 3. 跨过节点后能触发（概率 35%）——
{
  let hit = null
  for (let i = 0; i < 300 && !hit; i++) {
    const S = makeS()
    initLife(S)
    S.friends.forEach(f => { f.ageDays += NODE })
    const r = maybeTriggerLifeEvents(S, NODE)
    if (r.length === 1) hit = r[0]
  }
  ok(!!hit, '跨节点后能触发（35% 概率，300 次内应命中）')
  if (hit) {
    ok(['报恩', '寻仇', '夺宝', '婚配', '心魔'].includes(hit.type), '事件类型合法', hit.type)
    ok(typeof hit.title === 'string' && hit.title.length > 0, '有标题')
    ok(typeof hit.result === 'string' && hit.result.length > 0, '有结果描述')
  }
}

// —— 4. 单回合最多 1 件（两个 NPC 都跨节点）——
{
  let maxN = 0
  for (let i = 0; i < 100; i++) {
    const S = makeS()
    initLife(S)
    S.friends.forEach(f => { f.ageDays += NODE * 3 })
    const r = maybeTriggerLifeEvents(S, NODE * 3)
    maxN = Math.max(maxN, r.length)
  }
  ok(maxN <= 1, '单回合最多触发 1 件', 'got ' + maxN)
}

// —— 5. 一生上限 8 件 ——
{
  const S = makeS()
  const f = S.friends[0]
  f.life = [{ y: 1, t: '夺宝', title: 'a', result: 'b' }]
  initLife(S)
  for (let i = 0; i < 60; i++) {
    f.ageDays += NODE * 2
    S.ageDays += NODE * 2
    maybeTriggerLifeEvents(S, NODE * 2)
  }
  ok(f.life.length <= 8, '一生上限 8 件', 'got ' + f.life.length)
}

// —— 6. 连续跨节点至少触发 1 次（含保底）——
{
  const S = makeS()
  initLife(S)
  let any = false
  for (let k = 0; k < 6 && !any; k++) {
    S.friends.forEach(f => { f.ageDays += NODE })
    maybeTriggerLifeEvents(S, NODE)
    if (S.friends.some(f => f.life.length > 0)) any = true
  }
  ok(any, '连续跨 6 个节点至少触发 1 次（含保底）')
}

// —— 7. ageDays 为 null 的 NPC 能补齐 ——
{
  const S = makeS()
  S.friends[0].ageDays = null
  maybeTriggerLifeEvents(S, 1)
  ok(S.friends[0].ageDays != null, 'null ageDays 被补齐', 'got ' + S.friends[0].ageDays)
}

// —— 8. advanceFriendDays 补齐 null（不再永不变老）——
{
  const S = makeS()
  S.friends[0].ageDays = null
  advanceFriendDays(S, 100)
  ok(S.friends[0].ageDays === 10 * Y + 100, 'advanceFriendDays 补齐后正常累加', 'got ' + S.friends[0].ageDays)
}

// —— 9. removed 的 NPC 跳过 ——
{
  const S = makeS()
  S.friends[0].removed = true
  initLife(S)
  let hitRemoved = false
  for (let k = 0; k < 20; k++) {
    S.friends.forEach(f => { f.ageDays += NODE })
    const r = maybeTriggerLifeEvents(S, NODE)
    if (r.some(x => x.friend === '甲某')) hitRemoved = true
  }
  ok(!hitRemoved, '已移出名录的 NPC 不触发人生事件')
}

// —— 10. 三个时间来源都能触发 ——
{
  // 10a. AI 返回 age_days（applyChanges）
  let hit = false
  for (let i = 0; i < 60 && !hit; i++) {
    const S = makeS()
    applyChanges(S, { age_days: 1 })          // 初始化 _lifeNode
    applyChanges(S, { age_days: NODE * 3 })   // 跨过节点
    if (S.friends.some(f => f.life.length > 0)) hit = true
  }
  ok(hit, 'AI 返回 age_days 能触发')

  // 10b. 旅行：验证推进 NPC 年龄（触发判定逻辑已由其他用例覆盖）
  {
    const S = makeS()
    const other = S.map.find(l => l.id !== S.currentLoc && !gateReason(S, curLoc(S), l))
    ok(!!other, '存在可前往的其它地点')
    if (other) {
      const before = S.friends.map(f => f.ageDays)
      const r = travel(S, other.name)
      ok(r.ok === true, '旅行成功')
      ok(S.friends.every((f, i) => f.ageDays === before[i] + r.days),
        '旅行推进了所有 NPC 的年龄（含 ageDays 补齐）', JSON.stringify(S.friends.map(f => f.ageDays)))
      ok(Object.prototype.hasOwnProperty.call(r, 'life'), 'travel 返回 life 字段')
    }
  }

  // 10c. 使用耗时物品
  hit = false
  for (let i = 0; i < 60 && !hit; i++) {
    const S = makeS()
    useDirectItem(S, { name: '闭关丹', use_effect: { type: 'age_days', value: 1 } })
    useDirectItem(S, { name: '闭关丹', use_effect: { type: 'age_days', value: NODE * 3 } })
    if (S.friends.some(f => f.life.length > 0)) hit = true
  }
  ok(hit, '使用耗时物品能触发')
}

// —— 11. 提示词注入人生摘要（只取最近 2 条）——
{
  const S = makeS()
  S.friends[0].life = [
    { y: 12, t: '报恩', title: '甲某来报旧恩', result: '他带着厚礼登门' },
    { y: 20, t: '寻仇', title: '甲某寻仇上门', result: '他翻出旧怨' },
    { y: 25, t: '夺宝', title: '甲某为旧物相争', result: '他出价极高' }
  ]
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/人生大事/.test(p), '提示词含「人生大事」字段')
  ok(/甲某寻仇上门/.test(p), '注入倒数第 2 条')
  ok(/甲某为旧物相争/.test(p), '注入最近 1 条')
  ok(!/甲某来报旧恩/.test(p), '最早的被截掉（只保留 2 条）')
}

// —— 12. 事件结构完整 ——
{
  let sample = null
  for (let i = 0; i < 300 && !sample; i++) {
    const S = makeS()
    initLife(S)
    S.friends.forEach(f => { f.ageDays += NODE * 3 })
    const r = maybeTriggerLifeEvents(S, NODE * 3)
    if (r.length) sample = S.friends.find(f => f.life.length > 0)
  }
  ok(!!sample, '能取到触发样本')
  if (sample) {
    const e = sample.life[0]
    ok(typeof e.y === 'number', '事件有年份')
    ok(typeof e.t === 'string' && e.t.length > 0, '事件有类型')
    ok(typeof e.title === 'string' && e.title.length > 0, '事件有标题')
    ok(typeof e.result === 'string' && e.result.length > 0, '事件有结果')
  }
}

console.log('\nSMOKE_LIFE ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
