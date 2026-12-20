// 跨世界残留 回归测试
// 覆盖：追加/上限 10/权重淘汰/沉淀 harvest/提交去重/提示词注入/认领/触发窗口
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

const L = await import(base + '/engine/legacy.js')
const { applyChanges } = await import(base + '/engine/changes.js')
const { buildSystemPrompt } = await import(base + '/engine/prompt.js')
const { newGame } = await import(base + '/engine/state.js')
const { listPacks } = await import(base + '/worldviews/index.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

const BASE = newGame('测试者', listPacks()[0].id)

function makeS(over = {}) {
  const S = JSON.parse(JSON.stringify(BASE))
  S.ageDays = 30 * 360
  S.metaLegacy = []
  return Object.assign(S, over)
}

// —— 1. 追加残留 ——
{
  const S = makeS()
  const it = L.addLegacy(S, { world: 'xiuxian', type: '债务', text: '欠了陆战三千灵石', weight: 2 })
  ok(!!it, 'addLegacy 返回条目')
  ok(it.type === '债务', '类型正确')
  ok(it.weight === 2, '权重正确')
  ok(it.world === 'xiuxian', '记录来源世界')
  ok(it.at === 30 * 360, '记录年龄')
  ok(S.metaLegacy.length === 1, '写进列表')
}

// —— 2. 类型归一化 ——
{
  const S = makeS()
  ok(L.addLegacy(S, { text: 'a', type: '债务' }).type === '债务', '合法类型保留')
  ok(L.addLegacy(S, { text: 'b', type: '不存在' }).type === '恩怨', '非法类型回退恩怨')
  ok(L.addLegacy(S, { text: 'c' }).type === '恩怨', '缺类型回退恩怨')
}

// —— 3. 权重范围 ——
{
  const S = makeS()
  ok(L.addLegacy(S, { text: 'a', weight: 0 }).weight === 1, '权重下限 1')
  ok(L.addLegacy(S, { text: 'b', weight: 99 }).weight === 3, '权重上限 3')
  ok(L.addLegacy(S, { text: 'c', weight: 2.6 }).weight === 3, '权重四舍五入')
}

// —— 4. 空文本拒绝 ——
{
  const S = makeS()
  ok(L.addLegacy(S, { text: '' }) === null, '空文本返回 null')
  ok(L.addLegacy(S, { text: '   ' }) === null, '纯空格返回 null')
  ok(L.addLegacy(S, null) === null, 'null 返回 null')
  ok(L.addLegacy(null, { text: 'x' }) === null, 'null 存档返回 null')
}

// —— 5. 上限 10 条，按权重淘汰 ——
{
  const S = makeS()
  for (let i = 0; i < 12; i++) {
    L.addLegacy(S, { text: '事件' + i, weight: i < 6 ? 1 : 3 })  // 前 6 条低权重
  }
  ok(S.metaLegacy.length === 10, '上限 10 条', 'got ' + S.metaLegacy.length)
  ok(!S.metaLegacy.some(x => x.text === '事件0'), '最低权重最旧的被淘汰')
  ok(S.metaLegacy.some(x => x.text === '事件11'), '最新保留')
}

// —— 6. 沉淀 harvest：从委托与大事件提取 ——
{
  const S = makeS()
  S.worldview = 'xiuxian'
  S.quests = [{ title: '寻找失散的族人' }, { title: '护送商队' }]
  S.bigEvents = [
    { age: '20岁', text: '与故人决裂' },
    { age: '35岁', text: '闭关三年' }
  ]
  const out = L.harvestLegacy(S, { max: 3 })
  ok(out.length >= 2, '能提取出残留', 'got ' + out.length)
  ok(out.some(x => /寻找失散的族人/.test(x.text)), '未完成委托被提取')
  ok(out.some(x => /与故人决裂/.test(x.text)), '大事件被提取')
  ok(out.every(x => x.world === 'xiuxian'), '记录来源世界')
}

// —— 7. harvest 空存档 ——
{
  const S = makeS()
  S.quests = []
  S.bigEvents = []
  ok(L.harvestLegacy(S).length === 0, '空存档返回空数组')
  ok(L.harvestLegacy(null).length === 0, 'null 返回空数组')
  ok(L.harvestLegacy(S, { max: 0 }).length === 0, 'max=0 返回空')
}

// —— 8. commitLegacy 去重 ——
{
  const S = makeS()
  const a = L.commitLegacy(S, [
    { text: '因果甲', type: '债务' },
    { text: '因果甲', type: '债务' },   // 重复
    { text: '因果乙', type: '恩怨' }
  ])
  ok(a.length === 2, '去重后 2 条', 'got ' + a.length)
  ok(S.metaLegacy.length === 2, '写入 2 条')
  const b = L.commitLegacy(S, [{ text: '因果甲' }])
  ok(b.length === 0, '已存在的不再添加')
}

// —— 9. 提示词注入 ——
{
  const S = makeS()
  L.addLegacy(S, { text: '欠了陆战三千灵石', type: '债务' })
  L.addLegacy(S, { text: '与周明有旧怨', type: '恩怨' })
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/前世的因果/.test(p), '提示词含「前世的因果」')
  ok(/欠了陆战三千灵石/.test(p), '注入债务内容')
  ok(/与周明有旧怨/.test(p), '注入恩怨内容')
}

// —— 10. 无残留时不注入 ——
{
  const S = makeS()
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(!/前世的因果/.test(p), '无残留时不注入')
}

// —— 11. 提示词最多 6 条 ——
{
  const S = makeS()
  for (let i = 0; i < 10; i++) L.addLegacy(S, { text: '因果' + i })
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  const hits = (p.match(/因果\d/g) || []).length
  ok(hits <= 6, '提示词最多 6 条', 'got ' + hits)
}

// —— 12. 触发窗口 ——
{
  const S = makeS()
  L.addLegacy(S, { text: '因果甲' })
  ok(L.shouldTriggerLegacy(S, 1) === true, '第 1 回合该触发')
  ok(L.shouldTriggerLegacy(S, 5) === true, '第 5 回合该触发')
  ok(L.shouldTriggerLegacy(S, 10) === true, '第 10 回合该触发')
  ok(L.shouldTriggerLegacy(S, 11) === false, '第 11 回合不再强制')
  ok(L.shouldTriggerLegacy(makeS(), 1) === false, '无残留时不触发')
}

// —— 13. 认领残留 ——
{
  const S = makeS()
  L.addLegacy(S, { text: '欠了陆战三千灵石', type: '债务' })
  L.addLegacy(S, { text: '与周明有旧怨', type: '恩怨' })
  const c = L.claimLegacy(S, '欠了陆战三千灵石')
  ok(!!c, 'claimLegacy 返回被认领条目')
  ok(c.type === '债务', '类型正确')
  ok(S.metaLegacy.length === 1, '从列表移除', 'got ' + S.metaLegacy.length)
  ok(L.claimLegacy(S, '不存在') === null, '认领不存在的返回 null')
  ok(L.claimLegacy(S, '') === null, '空文本返回 null')
}

// —— 14. 部分匹配认领 ——
{
  const S = makeS()
  L.addLegacy(S, { text: '欠了陆战三千灵石', type: '债务' })
  const c = L.claimLegacy(S, '陆战')
  ok(!!c, '部分匹配可用')
}

// —— 15. changes.legacy 字段 ——
{
  const S = makeS()
  applyChanges(S, { legacy: { text: '欠下血债', type: '债务', weight: 3 } })
  ok(S.metaLegacy.length === 1, 'changes.legacy 写入')
  ok(S.metaLegacy[0].type === '债务', '类型正确')
  applyChanges(S, { legacy: ['因果甲', '因果乙'] })
  ok(S.metaLegacy.length === 3, '数组形式可用', 'got ' + S.metaLegacy.length)
}

// —— 16. changes.legacy_trigger ——
{
  const S = makeS()
  L.addLegacy(S, { text: '欠了陆战三千灵石' })
  applyChanges(S, { legacy_trigger: '欠了陆战三千灵石' })
  ok(S.metaLegacy.length === 0, '认领后移除', 'got ' + S.metaLegacy.length)
}

// —— 17. 摘要 ——
{
  const S = makeS()
  ok(L.legacySummary(S) === '', '空列表返回空串')
  ok(L.legacySummary(null) === '', 'null 返回空串')
  L.addLegacy(S, { text: '欠债', type: '债务' })
  L.addLegacy(S, { text: '旧怨', type: '恩怨' })
  const s = L.legacySummary(S)
  ok(/债务·欠债/.test(s), '摘要含类型与文本', s)
  ok(/恩怨·旧怨/.test(s), '摘要含第二条', s)
}

// —— 18. 常量 ——
{
  ok(L.LEGACY_LIMITS.LEGACY_MAX === 10, '上限 10')
  ok(L.LEGACY_LIMITS.TRIGGER_WINDOW === 10, '触发窗口 10')
  ok(L.LEGACY_LIMITS.LEGACY_TYPES.length === 4, '四种类型')
}

console.log('\nSMOKE_LEGACY ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
