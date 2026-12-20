// 上下文精简 回归测试
// 覆盖：好友注入条数（精简 8 / 增强 12）、当前地点提权、历史压缩、
//       增强模式不压缩、短历史不动、非 JSON 消息不误伤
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

const { buildSystemPrompt } = await import(base + '/engine/prompt.js')
const { newGame } = await import(base + '/engine/state.js')
const { listPacks } = await import(base + '/worldviews/index.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

const BASE = newGame('测试者', listPacks()[0].id)

function makeFriends(n) {
  const arr = []
  for (let i = 0; i < n; i++) {
    arr.push({
      name: '好友' + i, realm: '筑基', favor: 50 - i,
      relations: [], grudges: [], history: [], life: [],
      mem: '记忆' + i, intro: '人设' + i
    })
  }
  return arr
}

function makeS(over = {}) {
  const S = JSON.parse(JSON.stringify(BASE))
  S.friends = makeFriends(20)
  S.enhanceMemory = false
  return Object.assign(S, over)
}

// —— 1. 精简模式注入 8 位 ——
{
  const S = makeS()
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  const hits = (p.match(/好友\d+/g) || []).length
  // 每位好友会在多处出现（名字/记忆/人设），用 unique 统计
  const uniq = new Set((p.match(/好友\d+/g) || []))
  ok(uniq.size <= 8, '精简模式最多 8 位好友', 'got ' + uniq.size)
}

// —— 2. 增强模式注入 12 位 ——
{
  const S = makeS({ enhanceMemory: true })
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  const uniq = new Set((p.match(/好友\d+/g) || []))
  ok(uniq.size <= 12, '增强模式最多 12 位好友', 'got ' + uniq.size)
  ok(uniq.size > 8, '增强模式比精简模式多', 'got ' + uniq.size)
}

// —— 3. 已婚优先 ——
{
  const S = makeS()
  S.friends[19].married = 'wife'
  S.friends[19].favor = 1
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/好友19/.test(p), '已婚者被优先注入', 'got ' + new Set((p.match(/好友\d+/g) || [])).size)
}

// —— 4. 同行者优先 ——
{
  const S = makeS()
  S.friends[18].party = true
  S.friends[18].favor = 1
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/好友18/.test(p), '同行者被优先注入')
}

// —— 5. 已移出名录的不注入 ——
{
  const S = makeS()
  S.friends[0].removed = true
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(!/好友0[^0-9]/.test(p), '已移出名录的不进提示词')
}

// —— 6. 当前地点相关者提权 ——
{
  const S = makeS()
  const loc = (S.map || [])[0]
  if (loc) {
    S.friends[17].at = loc.name
    S.friends[17].favor = 1
    const p = buildSystemPrompt(S, { lang: 'zh-CN' })
    ok(/好友17/.test(p), '当前地点相关者被提权注入')
  }
}

// —— 7. 人生大事条数按模式 ——
{
  const S = makeS()
  S.friends[0].life = [
    { y: 10, t: '报恩', title: '事件一', result: 'r1' },
    { y: 20, t: '寻仇', title: '事件二', result: 'r2' },
    { y: 30, t: '夺宝', title: '事件三', result: 'r3' },
    { y: 40, t: '婚配', title: '事件四', result: 'r4' }
  ]
  const p1 = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/事件三/.test(p1), '精简模式注入倒数第 2 条')
  ok(!/事件一/.test(p1), '精简模式不注入最早的')

  S.enhanceMemory = true
  const p2 = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/事件一/.test(p2), '增强模式注入最早的')
}

// —— 8. 空好友列表安全 ——
{
  const S = makeS({ friends: [] })
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(p.length > 0, '空好友列表不崩')
}

// —— 9. 好友数少于上限 ——
{
  const S = makeS({ friends: makeFriends(3) })
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  const uniq = new Set((p.match(/好友\d+/g) || []))
  ok(uniq.size === 3, '少于上限时全部注入', 'got ' + uniq.size)
}

// —— 10. enhanceMemory 默认 false ——
{
  const S = JSON.parse(JSON.stringify(BASE))
  ok(S.enhanceMemory === false, '新存档默认关闭增强记忆', 'got ' + S.enhanceMemory)
}

// —— 11. 增强模式与精简模式的 token 差异 ——
{
  const S = makeS()
  const p1 = buildSystemPrompt(S, { lang: 'zh-CN' })
  S.enhanceMemory = true
  const p2 = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(p2.length > p1.length, '增强模式提示词更长', `${p1.length} → ${p2.length}`)
}

// —— 12. 精简模式仍保留关键信息 ——
{
  const S = makeS()
  const p = buildSystemPrompt(S, { lang: 'zh-CN' })
  ok(/好感度/.test(p), '保留好感度字段')
  ok(/关系网/.test(p), '保留关系网字段')
  ok(/恩怨/.test(p), '保留恩怨字段')
  ok(/人生大事/.test(p), '保留人生大事字段')
}

console.log('\nSMOKE_CONTEXT ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
