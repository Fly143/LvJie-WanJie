// 器物侵蚀 回归测试
// 覆盖：字段补齐、承载门槛、认主折减、温养衰减、反噬触发、摘要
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

const A = await import(base + '/engine/artifact.js')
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
  S.progress = 1000
  S.inventory = []
  return Object.assign(S, over)
}

function sword(over = {}) {
  return Object.assign({
    name: '青锋剑', type: 'equip', equipped: true, power: 100, price: 500
  }, over)
}

// —— 1. 字段补齐 ——
{
  const it = { name: '剑', type: 'equip' }
  A.ensureArtifact(it)
  ok(it.faithful === 0, 'faithful 默认 0', 'got ' + it.faithful)
  ok(it.qi === 100, 'qi 默认 100', 'got ' + it.qi)
  ok(it.rebellion === 0, 'rebellion 默认 0', 'got ' + it.rebellion)
  ok(A.ensureArtifact(null) === null, 'null 安全返回')
}

// —— 2. 无承载要求时可用 ——
{
  const S = makeS()
  const it = sword()
  const u = A.artifactUsable(S, it)
  ok(u.ok === true, '无 burden 时可用')
  ok(u.reason === 'unfaithful', '新装备是未认主状态', u.reason)
  ok(u.ratio === 0, 'faithful=0 时 ratio=0', 'got ' + u.ratio)
}

// —— 3. 承载不足不可用 ——
{
  const S = makeS()
  S.inventory = []
  const it = sword({ burden: 999999999 })
  const u = A.artifactUsable(S, it)
  ok(u.ok === false, 'burden 超过战力不可用')
  ok(u.reason === 'burden', 'reason 是 burden', u.reason)
  ok(A.artifactEffect(S, it, 100) === 0, '不可用时效果为 0')
}

// —— 4. 认主折减 ——
{
  const S = makeS()
  const it = sword({ faithful: 50 })
  ok(A.artifactEffect(S, it, 100) === 50, 'faithful 50 → 效果 50', 'got ' + A.artifactEffect(S, it, 100))
  it.faithful = 100
  ok(A.artifactEffect(S, it, 100) === 100, 'faithful 100 → 效果 100')
  it.faithful = 0
  ok(A.artifactEffect(S, it, 100) === 0, 'faithful 0 → 效果 0')
}

// —— 5. 温养不足效果减半 ——
{
  const S = makeS()
  const it = sword({ faithful: 100, qi: 29 })
  ok(A.artifactEffect(S, it, 100) === 50, 'qi 29 → 效果减半', 'got ' + A.artifactEffect(S, it, 100))
  it.qi = 30
  ok(A.artifactEffect(S, it, 100) === 100, 'qi 30 → 效果正常', 'got ' + A.artifactEffect(S, it, 100))
  ok(A.isSleeping({ qi: 29 }) === true, 'qi 29 判定沉睡')
  ok(A.isSleeping({ qi: 30 }) === false, 'qi 30 不沉睡')
}

// —— 6. 温养恢复 ——
{
  const it = sword({ qi: 10, faithful: 20, rebellion: 60 })
  const r = A.nurtureArtifact(it)
  ok(r.ok === true, 'nurtureArtifact 成功')
  ok(it.qi === 30, 'qi +20', 'got ' + it.qi)
  ok(it.faithful === 25, 'faithful +5', 'got ' + it.faithful)
  ok(it.rebellion === 40, 'rebellion -20', 'got ' + it.rebellion)
}

// —— 7. 温养上限 ——
{
  const it = sword({ qi: 95, faithful: 98 })
  A.nurtureArtifact(it)
  ok(it.qi === 100, 'qi 上限 100', 'got ' + it.qi)
  ok(it.faithful === 100, 'faithful 上限 100', 'got ' + it.faithful)
  A.nurtureArtifact(it)
  ok(it.qi === 100, '再次温养不超上限')
}

// —— 8. 使用累积认主 ——
{
  const it = sword({ faithful: 0 })
  A.useArtifact(it)
  ok(it.faithful === 5, '使用后 +5', 'got ' + it.faithful)
  for (let i = 0; i < 30; i++) A.useArtifact(it)
  ok(it.faithful === 100, '认主上限 100', 'got ' + it.faithful)
}

// —— 9. 每回合衰减 ——
{
  const S = makeS({ inventory: [sword({ qi: 100 })] })
  const r = A.tickArtifacts(S)
  ok(r.length === 0, '正常衰减不产生事件')
  ok(S.inventory[0].qi === 97, 'qi -3', 'got ' + S.inventory[0].qi)
}

// —— 10. 未装备不衰减 ——
{
  const S = makeS({ inventory: [sword({ qi: 100, equipped: false })] })
  A.tickArtifacts(S)
  ok(S.inventory[0].qi === 100, '未装备不衰减', 'got ' + S.inventory[0].qi)
}

// —— 11. 反噬累积与触发 ——
{
  const S = makeS({ inventory: [sword({ qi: 0, rebellion: 90, faithful: 0 })] })
  S.progress = 1000
  const r = A.tickArtifacts(S)
  ok(r.length === 1, '反噬触发一次', 'got ' + r.length)
  ok(r[0].type === 'rebellion', '事件类型 rebellion')
  ok(r[0].loss === 100, '扣 10% 修为', 'got ' + r[0].loss)
  ok(S.progress === 900, 'progress 扣减', 'got ' + S.progress)
  ok(S.inventory[0].rebellion === 0, 'rebellion 重置', 'got ' + S.inventory[0].rebellion)
  ok(S.inventory[0].qi === 30, 'qi 回到 30', 'got ' + S.inventory[0].qi)
}

// —— 12. 反噬未满不触发 ——
{
  const S = makeS({ inventory: [sword({ qi: 0, rebellion: 50 })] })
  S.progress = 1000
  const r = A.tickArtifacts(S)
  ok(r.length === 0, 'rebellion 50 不触发')
  ok(S.inventory[0].rebellion === 60, 'rebellion +10', 'got ' + S.inventory[0].rebellion)
  ok(S.progress === 1000, 'progress 不变')
}

// —— 13. 反噬上限 ——
{
  const S = makeS({ inventory: [sword({ qi: 0, rebellion: 95 })] })
  A.tickArtifacts(S)
  ok(S.inventory[0].rebellion <= 100, 'rebellion 不超 100', 'got ' + S.inventory[0].rebellion)
}

// —— 14. 摘要 ——
{
  ok(A.artifactSummary(null) === '', 'null 返回空串')
  ok(A.artifactSummary(sword({ faithful: 100, qi: 100 })) === '', '完美状态返回空串')
  const s1 = A.artifactSummary(sword({ faithful: 50 }))
  ok(/认主 50%/.test(s1), '未认主显示进度', s1)
  const s2 = A.artifactSummary(sword({ qi: 10 }))
  ok(/温养不足/.test(s2), '温养不足有提示', s2)
  const s3 = A.artifactSummary(sword({ rebellion: 40 }))
  ok(/反噬 40%/.test(s3), '反噬显示进度', s3)
  const s4 = A.artifactSummary(sword({ burden: 500 }))
  ok(/需战力 500/.test(s4), '承载需求显示', s4)
}

// —— 15. 多装备同时 tick ——
{
  const S = makeS({
    inventory: [
      sword({ name: '剑一', qi: 100 }),
      sword({ name: '剑二', qi: 5 }),
      sword({ name: '剑三', qi: 100, equipped: false })
    ]
  })
  A.tickArtifacts(S)
  ok(S.inventory[0].qi === 97, '装备一衰减')
  ok(S.inventory[1].qi === 2, '装备二衰减', 'got ' + S.inventory[1].qi)
  ok(S.inventory[2].qi === 100, '未装备的不衰减')
}

// —— 16. 空存档安全 ——
{
  ok(A.tickArtifacts(null).length === 0, 'null 存档安全')
  ok(A.tickArtifacts({}).length === 0, '无 inventory 安全')
  ok(A.tickArtifacts({ inventory: [] }).length === 0, '空 inventory 安全')
}

// —— 17. 常量 ——
{
  ok(A.ARTIFACT_LIMITS.FAITHFUL_MAX === 100, 'FAITHFUL_MAX = 100')
  ok(A.ARTIFACT_LIMITS.QI_MAX === 100, 'QI_MAX = 100')
  ok(A.ARTIFACT_LIMITS.QI_DECAY_PER_TURN === 3, '每回合 -3')
  ok(A.ARTIFACT_LIMITS.QI_NURTURE === 20, '温养 +20')
  ok(A.ARTIFACT_LIMITS.USE_FAITHFUL_GAIN === 5, '使用 +5')
}

console.log('\nSMOKE_ARTIFACT ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
