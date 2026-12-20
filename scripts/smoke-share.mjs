// 分享图 回归测试
// 覆盖：CJK 换行（按字宽）、半角折半、空行保留、排版数据、块数上限、非浏览器报错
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

const S = await import(base + '/ui/share.js')
const { boardView } = await import(base + '/engine/board.js')

let pass = 0, fail = 0
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ok   ' + msg) }
  else { fail++; console.log('  FAIL ' + msg + (extra ? ' — ' + extra : '')) }
}

// —— 1. 纯中文按字换行 ——
{
  const lines = S.wrapCJK('一二三四五六七八九十', 4)
  ok(lines.length === 3, '10 字 / 4 → 3 行', 'got ' + lines.length)
  ok(lines[0] === '一二三四', '第一行 4 字', lines[0])
  ok(lines[1] === '五六七八', '第二行 4 字', lines[1])
  ok(lines[2] === '九十', '余 2 字', lines[2])
}

// —— 2. 半角按 0.5 计 ——
{
  const lines = S.wrapCJK('aaaaaaaaaa', 4)   // 10 个半角 = 5 字宽
  ok(lines.length === 2, '10 半角 / 4 → 2 行', 'got ' + lines.length)
  ok(lines[0] === 'aaaaaaaa', '第一行 8 个半角', lines[0])
}

// —— 3. 中英混排 ——
{
  const lines = S.wrapCJK('甲乙abc丙丁', 4)
  // 甲(1)乙(1)a(.5)b(.5)c(.5) = 4 → 断
  ok(lines[0] === '甲乙abc', '混排第一行', lines[0])
  ok(lines[1] === '丙丁', '混排第二行', lines[1])
}

// —— 4. 空行保留 ——
{
  const lines = S.wrapCJK('甲\n\n乙', 10)
  ok(lines.length === 3, '空行保留', 'got ' + lines.length)
  ok(lines[1] === '', '第二行为空', JSON.stringify(lines[1]))
}

// —— 5. 空文本 ——
{
  ok(S.wrapCJK('', 10).length === 0, '空串返回空数组')
  ok(S.wrapCJK(null, 10).length === 0, 'null 返回空数组')
}

// —— 6. 不超限 ——
{
  const lines = S.wrapCJK('一二三四五六七八九十一二三四五六七八九十', 7)
  ok(lines.every(l => l.length <= 7), '每行不超 maxChars', JSON.stringify(lines))
}

// —— 7. maxChars 下限保护 ——
{
  const lines = S.wrapCJK('一二三四五', 0)
  ok(lines.length >= 1, 'maxChars=0 不崩')
}

// —— 8. 传记排版 ——
{
  const bio = {
    title: '沈青崖传',
    styleName: '野史',
    volumes: {
      overview: '沈青崖，筑基，一生六十八岁。',
      cultivation: '境界止于筑基。',
      causality: '与故人决裂。',
      legacy: '身无长物。',
      records: '所知之人：陆战、周明。'
    }
  }
  const l = S.buildShareLayout(bio)
  ok(!!l, '能生成排版')
  ok(l.title === '沈青崖传', '标题正确')
  ok(/野史/.test(l.meta), '元信息含笔法')
  ok(l.blocks.length === 5, '五个卷', 'got ' + l.blocks.length)
  ok(l.blocks[0].head === '概览', '第一块是概览')
  ok(l.blocks[0].lines.length > 0, '第一块有内容')
}

// —— 9. 缺卷时跳过 ——
{
  const bio = {
    title: '残卷',
    volumes: { overview: '只有概览。', cultivation: '', causality: '', legacy: '', records: '' }
  }
  const l = S.buildShareLayout(bio)
  ok(l.blocks.length === 1, '只排有内容的卷', 'got ' + l.blocks.length)
}

// —— 10. 兜底标记 ——
{
  const bio = { title: '某传', fallback: true, note: '此卷由系统据残卷补录，非 AI 所撰。', volumes: { overview: '内容' } }
  const l = S.buildShareLayout(bio)
  ok(/据残卷补录/.test(l.meta), '元信息含兜底标记')
  ok(/非 AI 所撰/.test(l.note), 'note 保留')
}

// —— 11. 空传记返回 null ——
{
  ok(S.buildShareLayout(null) === null, 'null 返回 null')
  ok(S.buildShareLayout({}) === null, '无 volumes 返回 null')
}

// —— 12. 换行参数生效 ——
{
  const bio = { title: 'T', volumes: { overview: '一二三四五六七八九十' } }
  const l1 = S.buildShareLayout(bio, { maxChars: 3 })
  const l2 = S.buildShareLayout(bio, { maxChars: 20 })
  ok(l1.blocks[0].lines.length > l2.blocks[0].lines.length, '窄宽度行数更多')
}

// —— 13. 生涯榜排版 ——
{
  const l = S.buildBoardLayout(null)
  ok(l.title === '生涯榜', '标题正确')
  ok(l.blocks.length === 4, '四条赛道', 'got ' + l.blocks.length)
  ok(l.blocks[0].head === '最高境界', '第一块是境界')
  ok(l.blocks[1].head === '最长寿命', '第二块是寿命')
  ok(/历经/.test(l.meta), '元信息含累计')
}

// —— 14. 非浏览器环境报错 ——
{
  let threw = false
  try { S.drawShareImage({ title: 'T', blocks: [] }) } catch (e) { threw = true }
  ok(threw, '无 document 时 drawShareImage 抛错')
  let threw2 = false
  try { S.biographyShareImage({ title: 'T', volumes: { overview: 'x' } }) } catch (e) { threw2 = true }
  ok(threw2, '无 document 时 biographyShareImage 抛错')
}

// —— 15. 尺寸常量 ——
{
  ok(S.SHARE_W === 750, '宽 750')
  ok(S.SHARE_H === 1000, '高 1000')
}

// —— 16. 长文本截断在排版层不爆 ——
{
  const long = '一'.repeat(2000)
  const l = S.buildShareLayout({ title: '长', volumes: { overview: long } })
  ok(l.blocks[0].lines.length > 10, '长文本分成多行')
  ok(l.blocks[0].lines.every(x => x.length <= 26), '每行不超默认宽度')
}

console.log('\nSMOKE_SHARE ' + pass + '/' + (pass + fail))
process.exit(fail ? 1 : 0)
