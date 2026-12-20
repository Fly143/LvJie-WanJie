// 往生录 + 寿元判定 回归测试
// 覆盖：八笔法、输入组装、五卷兜底、文本导出、寿元三阶段判定、无 Key 时走兜底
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

const B = await import(base + '/engine/biography.js')
const { checkLifespan } = await import(base + '/engine/event.js')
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
  S.name = '沈青崖'
  S.ageDays = 68 * 360
  S.bigEvents = [
    { age: '10岁', text: '上山学艺' },
    { age: '22岁', text: '破境筑基' },
    { age: '40岁', text: '与故人决裂' },
    { age: '55岁', text: '闭关于青云峰' }
  ]
  S.friends = [
    { name: '陆战', realm: '筑基', favor: 70, married: null, removed: false },
    { name: '周明', realm: '金丹', favor: 20, married: null, removed: true }
  ]
  S.inventory = [
    { name: '青锋剑', count: 1, price: 500 },
    { name: '聚气丹', count: 3, price: 80 }
  ]
  S.quests = [{ title: '寻访旧友' }]
  return Object.assign(S, over)
}

// —— 1. 八种笔法 ——
{
  ok(B.BIO_STYLES.length === 8, '八种笔法', 'got ' + B.BIO_STYLES.length)
  const ids = B.BIO_STYLES.map(s => s.id)
  ok(new Set(ids).size === 8, '笔法 id 无重复')
  ok(B.BIO_STYLES.every(s => s.name && s.hint), '每种笔法有名称与说明')
  ok(B.getBioStyle('nope').id === B.BIO_STYLES[0].id, '未知笔法回退到第一个')
  ok(B.BIO_STYLES.some(s => s.id === 'wild'), '含野史')
  ok(B.BIO_STYLES.some(s => s.id === 'verdict'), '含判词')
  ok(B.BIO_STYLES.some(s => s.id === 'epitaph'), '含墓志铭')
}

// —— 2. 输入组装 ——
{
  const S = makeS()
  const input = B.buildBiographyInput(S)
  ok(!!input, '能组装输入')
  ok(input.name === '沈青崖', '姓名正确', input.name)
  ok(/岁/.test(input.age), '年龄格式化', input.age)
  ok(input.bigEvents.length === 4, '大事件取末 20 条', 'got ' + input.bigEvents.length)
  ok(input.friends.length === 1, '已移出名录者不进输入', 'got ' + input.friends.length)
  ok(input.items.length === 2, '遗物按价值取前 10', 'got ' + input.items.length)
  ok(input.items[0].includes('青锋剑'), '遗物按价值降序', input.items[0])
  ok(input.quests.length === 1, '未了之事')
  ok(B.buildBiographyInput(null) === null, 'null 存档返回 null')
}

// —— 3. 模板兜底：五卷齐全 ——
{
  const S = makeS()
  const bio = B.fallbackBiography(S, 'wild')
  ok(bio.fallback === true, '标记为兜底')
  ok(bio.style === 'wild', '笔法正确')
  ok(bio.styleName === '野史', '笔法名正确', bio.styleName)
  ok(bio.title.length > 0, '有标题', bio.title)
  ok(typeof bio.note === 'string' && bio.note.length > 0, '有兜底说明')
  for (const k of ['overview', 'cultivation', 'causality', 'legacy', 'records']) {
    ok(typeof bio.volumes[k] === 'string' && bio.volumes[k].length > 0, '卷有内容：' + k)
  }
  ok(/沈青崖/.test(bio.volumes.overview), '概览含姓名')
  ok(/68/.test(bio.volumes.overview), '概览含年龄')
}

// —— 4. 兜底对空存档也不崩 ——
{
  const bio = B.fallbackBiography(null, 'epitaph')
  ok(bio.fallback === true, 'null 存档也能兜底')
  ok(bio.volumes.overview.length > 0, '概览非空')
}

// —— 5. 文本导出 ——
{
  const S = makeS()
  const bio = B.fallbackBiography(S, 'note')
  const text = B.biographyText(bio)
  ok(text.length > 0, '能导出文本')
  ok(/一、概览/.test(text), '含卷标题')
  ok(/笔法/.test(text), '含笔法说明')
  ok(/非 AI 所撰/.test(text), '含兜底声明')
  ok(B.biographyText(null) === '', 'null 返回空串')
}

// —— 6. 寿元三阶段判定 ——
{
  const S = makeS()
  S.ageDays = 999 * 360  // 远超寿元
  const EV1 = {}
  const r1 = checkLifespan(S, EV1)
  ok(r1 && r1.warn === true, '第一次：警告', JSON.stringify(r1))
  ok(EV1.deathWarn === true, 'EV.deathWarn 置位')
  ok(!EV1.death, '第一次不判定死亡')
  ok(S.death.count === 1, '计数 1', 'got ' + S.death.count)

  const EV2 = {}
  const r2 = checkLifespan(S, EV2)
  ok(r2 && r2.warn === true, '第二次：仍警告')
  ok(!EV2.death, '第二次不判定死亡')

  const EV3 = {}
  const r3 = checkLifespan(S, EV3)
  ok(r3 && r3.death === true, '第三次：判定死亡', JSON.stringify(r3))
  ok(EV3.death && EV3.death.ready === true, 'EV.death.ready 置位')
  ok(S.death.pending === true, 'S.death.pending 置位')
}

// —— 7. 未超寿元时清零 ——
{
  const S = makeS()
  S.ageDays = 999 * 360
  checkLifespan(S, {})
  checkLifespan(S, {})
  ok(S.death.count === 2, '计数累加到 2')
  S.ageDays = 20 * 360  // 突破境界后寿元恢复
  const r = checkLifespan(S, {})
  ok(r === null, '未超寿元返回 null')
  ok(S.death.count === 0, '计数清零')
  ok(S.death.pending === false, 'pending 清除')
}

// —— 8. 无 Key 时 generateBiography 走兜底（不崩、不空白）——
{
  const S = makeS()
  S.playerKeys = []
  S.selectedKey = 0
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 3000)
  let bio = null
  try {
    bio = await B.generateBiography(S, { keyObj: null, signal: ctl.signal })
  } catch (e) {
    ok(false, 'generateBiography 抛错: ' + e.message)
  } finally {
    clearTimeout(timer)
  }
  if (bio) {
    ok(true, 'generateBiography 返回结果')
    ok(bio.fallback === true, '无 Key 时走兜底', 'fallback=' + bio.fallback)
    ok(bio.volumes && bio.volumes.overview.length > 0, '兜底内容非空')
  }
}

console.log('\nSMOKE_BIO ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
