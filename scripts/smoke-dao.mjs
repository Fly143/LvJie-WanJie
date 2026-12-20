// 道途与意境 回归测试
// 覆盖：开启/延续/上限 6/消退 40 年/批量字段/意境池/持久化/提示词注入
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

const D = await import(base + '/engine/dao.js')
const { advanceFriendDays } = await import(base + '/engine/npc-memory.js')
const { applyChanges } = await import(base + '/engine/changes.js')
const { buildSystemPrompt } = await import(base + '/engine/prompt.js')
const { newGame } = await import(base + '/engine/state.js')
const { listPacks } = await import(base + '/worldviews/index.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

const Y = 360
const BASE = newGame('测试者', listPacks()[0].id)

function makeS(over = {}) {
  const S = JSON.parse(JSON.stringify(BASE))
  S.ageDays = 30 * Y
  S.daoList = []
  S.lastMood = null
  return Object.assign(S, over)
}

// —— 1. 开启道途 ——
{
  const S = makeS()
  const d = D.advanceDao(S, '剑道', 5)
  ok(!!d, 'advanceDao 返回条目')
  ok(d.name === '剑道', '名称正确')
  ok(d.years === 5, '累计年数正确', 'got ' + d.years)
  ok(d.openedAt === 30, '记录开启年龄', 'got ' + d.openedAt)
  ok(d.lastAt === 30, '记录最后循道年龄')
  ok(S.daoList.length === 1, '写进 daoList')
}

// —— 2. 延续同一道途（不新增条目）——
{
  const S = makeS()
  D.advanceDao(S, '剑道', 5)
  S.ageDays = 40 * Y
  const d2 = D.advanceDao(S, '剑道', 3)
  ok(S.daoList.length === 1, '同一道途不新增条目')
  ok(d2.years === 8, '年数累加', 'got ' + d2.years)
  ok(d2.lastAt === 40, 'lastAt 更新', 'got ' + d2.lastAt)
  ok(d2.openedAt === 30, 'openedAt 不变', 'got ' + d2.openedAt)
}

// —— 3. 名称归一化（去空格、截断）——
{
  const S = makeS()
  const d = D.advanceDao(S, '  剑  道  ', 1)
  ok(d.name === '剑  道', '去首尾空格', JSON.stringify(d.name))
  const d2 = D.advanceDao(S, '这是一个超过十二个字的长道途名称', 1)
  ok(d2.name.length <= 12, '名称截断到 12 字', 'got ' + d2.name.length)
  ok(D.advanceDao(S, '', 1) === null, '空名返回 null')
  ok(D.advanceDao(S, '   ', 1) === null, '纯空格返回 null')
}

// —— 4. 上限 6 条 ——
{
  const S = makeS()
  for (let i = 0; i < 10; i++) D.advanceDao(S, '道' + i, 1)
  ok(S.daoList.length === 6, '上限 6 条', 'got ' + S.daoList.length)
  ok(D.advanceDao(S, '第七道', 1) === null, '超过上限返回 null')
}

// —— 5. 消退：超 40 年未循 ——
{
  const S = makeS()
  D.advanceDao(S, '剑道', 1)
  D.advanceDao(S, '佛道', 1)
  S.ageDays = (30 + 41) * Y   // 41 年后
  const removed = D.decayDao(S)
  ok(removed.length === 2, '两条都消退', JSON.stringify(removed))
  ok(S.daoList.length === 0, 'daoList 清空')
}

// —— 6. 未超 40 年不消退 ——
{
  const S = makeS()
  D.advanceDao(S, '剑道', 1)
  S.ageDays = (30 + 39) * Y   // 39 年后
  const removed = D.decayDao(S)
  ok(removed.length === 0, '39 年不消退')
  ok(S.daoList.length === 1, '道途保留')
}

// —— 7. 刚循过道途不会消退（lastAt 刷新）——
{
  const S = makeS()
  D.advanceDao(S, '剑道', 1)
  S.ageDays = (30 + 35) * Y
  D.advanceDao(S, '剑道', 1)   // 35 岁时再循
  S.ageDays = (30 + 50) * Y   // 50 岁（距上次 15 年）
  const removed = D.decayDao(S)
  ok(removed.length === 0, 'lastAt 刷新后不消退')
}

// —— 8. 批量字段 applyDaoField ——
{
  const S = makeS()
  const r1 = D.applyDaoField(S, '剑道')
  ok(r1.length === 1, '字符串字段可用')
  const r2 = D.applyDaoField(S, ['剑道', '佛道'])
  ok(r2.length === 2, '数组字段可用', 'got ' + r2.length)
  const r3 = D.applyDaoField(S, [{ name: '道家', years: 3 }])
  ok(r3.length === 1 && r3[0].years === 3, '对象字段带年数')
  ok(D.applyDaoField(S, null).length === 0, 'null 返回空数组')
  ok(D.applyDaoField(S, '').length === 0, '空串返回空数组')
}

// —— 9. 意境池 ——
{
  ok(D.MOODS.length >= 5, '意境池至少 5 个', 'got ' + D.MOODS.length)
  ok(D.MOODS.every(m => m.id && m.name && m.hint), '每个意境有 id/name/hint')
  const m = D.rollMood()
  ok(!!m && !!m.id, 'rollMood 返回有效意境')
  const S = makeS()
  const s1 = D.setMood(S, m)
  ok(s1.id === m.id, 'setMood 返回同一意境')
  ok(S.lastMood === m.id, 'lastMood 持久化')
  ok(D.currentMood(S).id === m.id, 'currentMood 读回')
  ok(D.currentMood(makeS()) === null, '无意境时返回 null')
}

// —— 10. 意境字符串 id ——
{
  const S = makeS()
  const m = D.setMood(S, 'wrath')
  ok(m && m.name === '愤懑', '字符串 id 可用', m && m.name)
  ok(D.setMood(S, '不存在') === null, '未知 id 返回 null')
}

// —— 11. 提示词注入 ——
{
  const S = makeS()
  D.advanceDao(S, '剑道', 10)
  D.advanceDao(S, '佛道', 5)
  D.setMood(S, 'clear')
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/道途/.test(p), '提示词含「道途」')
  ok(/剑道/.test(p), '提示词含道途名')
  ok(/佛道/.test(p), '提示词含第二个道途')
  ok(/当前心境：澄明/.test(p), '提示词含心境')
}

// —— 12. 无意境时提示词不注入 ——
{
  const S = makeS()
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(!/当前心境/.test(p), '无意境时不注入')
  // 注意：提示词里有一段通用的「长线机制」说明（教 AI 如何使用 dao 字段），
  // 所以这里不能简单检查「道途」二字，而应检查是否注入了该玩家的专属道途块。
  ok(!/你长期践行「/.test(p), '无道途时不注入专属道途块')
  ok(!/道途\*\*：/.test(p), '无道途时不注入道途标题')
}

// —— 13. 道途摘要带「将消退」提示 ——
{
  const S = makeS()
  D.advanceDao(S, '剑道', 1)
  S.ageDays = (30 + 37) * Y   // 距上次 37 年（> 35 阈值）
  const s = D.daoSummary(S)
  ok(/将消退/.test(s), '接近消退时提示', s)
}

// —— 14. 时间推进触发消退（advanceFriendDays 内）——
{
  const S = makeS()
  S.friends = [{ name: '甲某', ageDays: 30 * Y }]
  // 构造「41 年未循」的道途（lastAt=0，当前 41 岁）
  S.daoList = [{ name: '剑道', years: 1, openedAt: 0, lastAt: 0 }]
  S.ageDays = 41 * Y
  // advanceFriendDays 内部会调 decayDao（时间推进的统一入口）
  advanceFriendDays(S, 1)
  ok(S.daoList.length === 0, '时间推进后道途消退', 'got ' + S.daoList.length)
}

// —— 15. changes.dao 字段 ——
{
  const S = makeS()
  applyChanges(S, { dao: '剑道' })
  ok(S.daoList.length === 1, 'changes.dao 开启道途')
  ok(S.daoList[0].name === '剑道', '道途名正确')
  applyChanges(S, { daos: ['佛道', '道家'] })
  ok(S.daoList.length === 3, 'changes.daos 数组可用', 'got ' + S.daoList.length)
}

// —— 16. daoSummary 空 ——
{
  const S = makeS()
  ok(D.daoSummary(S) === '', '空列表返回空串')
  ok(D.daoSummary(null) === '', 'null 返回空串')
}

console.log('\nSMOKE_DAO ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
