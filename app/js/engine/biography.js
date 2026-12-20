// 往生录：角色死亡时的传记生成
//
// 设计要点
// 1. 八种笔法（野史/判词/行状/墓志铭/传奇/话本/笔记/诏书），同一份生平可切换重写
// 2. 五卷结构（概览/修行/因果/遗泽/纪事）
// 3. 一次 LLM 调用，输入 ≤ 4K token，输出 ≤ 2K token
// 4. **必须有模板兜底**：LLM 失败时仍要给出内容，否则比没有更糟
//
// 注意：本模块不负责死亡判定（那是 event/state 的职责），只负责「生成传记」。

import { ageLabel } from './util.js'
import { tierLabel } from './progression.js'
import { callLLM } from './llm.js'

export const BIO_STYLES = [
  { id: 'wild', name: '野史', hint: '市井传闻口吻，夹杂八卦与猜测，可信度存疑' },
  { id: 'verdict', name: '判词', hint: '官府判决书口吻，冷硬简练，只列罪状与断语' },
  { id: 'record', name: '行状', hint: '门生故吏所撰，重德行与功绩，隐恶扬善' },
  { id: 'epitaph', name: '墓志铭', hint: '刻石之文，克制庄重，不议短长' },
  { id: 'legend', name: '传奇', hint: '唐人传奇笔法，重奇遇与异事，结尾常有议论' },
  { id: 'story', name: '话本', hint: '说书人口吻，有起承转合，常向听众发问' },
  { id: 'note', name: '笔记', hint: '文人随笔，片段式，夹带感慨与考据' },
  { id: 'edict', name: '诏书', hint: '朝廷诏令口吻，正式威严，以「奉天承运」起笔' }
]

export const BIO_VOLUMES = ['overview', 'cultivation', 'causality', 'legacy', 'records']

export function getBioStyle(id) {
  return BIO_STYLES.find(s => s.id === id) || BIO_STYLES[0]
}

export function randomBioStyle() {
  return BIO_STYLES[Math.floor(Math.random() * BIO_STYLES.length)].id
}

/** 组装传记输入：只取有代表性的片段，控制 token */
export function buildBiographyInput(S) {
  if (!S) return null
  const big = (S.bigEvents || [])
    .slice(-20)
    .map(e => String((e && (e.age ? e.age + '：' + e.text : e.text)) || '').trim())
    .filter(Boolean)
  const friends = (S.friends || [])
    .filter(f => f && !f.removed)
    .slice(-12)
    .map(f => `${f.name}（${f.realm || '未知'}，好感 ${Math.round(Number(f.favor) || 0)}${f.married ? '，已結' : ''}）`)
  const quests = (S.quests || [])
    .slice(-10)
    .map(q => String((q && (q.title || q.name)) || '').trim())
    .filter(Boolean)
  const items = (S.inventory || [])
    .filter(it => it && (Number(it.price) > 0))
    .sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0))
    .slice(0, 10)
    .map(it => `${it.name}×${it.count || 1}`)
  return {
    name: String(S.name || '无名者'),
    world: String(S.worldview || ''),
    age: ageLabel(S.ageDays),
    tier: tierLabel(S),
    bigEvents: big,
    friends,
    quests,
    items
  }
}

/** 从模型输出里抠出 JSON（容忍 markdown 包裹与前后废话） */
function extractJSON(text) {
  const s = String(text || '')
  const m = s.match(/\{[\s\S]*\}/)
  if (!m) return null
  try { return JSON.parse(m[0]) } catch (e) { return null }
}

function normVolumes(src) {
  const out = {}
  for (const k of BIO_VOLUMES) {
    out[k] = src && typeof src[k] === 'string' ? src[k].trim().slice(0, 1200) : ''
  }
  return out
}

function hasContent(v) {
  return BIO_VOLUMES.some(k => v && String(v[k] || '').trim().length > 0)
}

/**
 * 生成传记。
 * @param {object} S 存档
 * @param {{style?:string, keyObj?:object, signal?:AbortSignal}} opts
 * @returns {Promise<object>} { style, styleName, title, volumes, fallback, at }
 */
export async function generateBiography(S, opts = {}) {
  const styleId = opts.style || randomBioStyle()
  const style = getBioStyle(styleId)
  const input = buildBiographyInput(S)
  if (!input) return fallbackBiography(S, styleId)

  const system = [
    '你是一位史官兼文人，擅长以不同笔法为人物立传。',
    `本次笔法：${style.name}——${style.hint}。`,
    '严格按该笔法的语气与措辞撰写，不要混用其他风格。',
    '只依据给定材料，不得虚构材料中不存在的人物、地点与事件；材料不足处可留白，不要编造。',
    '只输出一个 JSON 对象，不要 markdown、不要多余文字。'
  ].join('\n')

  const user = [
    `为以下人物撰写传记（${style.name}）：`,
    `姓名：${input.name}`,
    `世界观：${input.world}`,
    `终年：${input.age}`,
    `境界：${input.tier}`,
    '',
    '【生平大事】',
    input.bigEvents.length ? input.bigEvents.map((x, i) => `${i + 1}. ${x}`).join('\n') : '（无）',
    '',
    '【相关人物】',
    input.friends.length ? input.friends.join('、') : '（无）',
    '',
    '【未了之事】',
    input.quests.length ? input.quests.join('、') : '（无）',
    '',
    '【遗留之物】',
    input.items.length ? input.items.join('、') : '（无）',
    '',
    '输出 JSON，字段如下（每卷 150–400 字，用中文）：',
    '{',
    '  "title": "传记标题，如《某某传》",',
    '  "overview": "概览：是谁、活了多少岁、一辈子如何度过",',
    '  "cultivation": "修行：境界轨迹与关键突破",',
    '  "causality": "因果：恩怨线索与未了之事",',
    '  "legacy": "遗泽：留下的东西与影响",',
    '  "records": "纪事：可考的大事年表"',
    '}'
  ].join('\n')

  try {
    const r = await callLLM({
      keyObj: opts.keyObj,
      system,
      user,
      forceJson: true,
      signal: opts.signal,
      // 死亡结算不能卡太久：20 秒拿不到就走模板兜底
      timeoutMs: 20000
    })
    if (r && r.ok && r.text) {
      const json = extractJSON(r.text)
      if (json) {
        const volumes = normVolumes(json)
        if (hasContent(volumes)) {
          return {
            style: styleId,
            styleName: style.name,
            title: String(json.title || (input.name + '传')).slice(0, 40),
            volumes,
            fallback: false,
            at: Date.now()
          }
        }
      }
    }
  } catch (e) {
    /* 落到模板兜底 */
  }
  return fallbackBiography(S, styleId)
}

/** 模板兜底：LLM 失败时仍给出可读内容，并明确标注非 AI 所撰 */
export function fallbackBiography(S, styleId) {
  const style = getBioStyle(styleId)
  const input = buildBiographyInput(S) || { name: '无名者', age: '不知', tier: '不知', bigEvents: [], friends: [], items: [] }
  const big = input.bigEvents.slice(-5)
  const friends = input.friends.slice(-5).map(x => x.split('（')[0])
  const items = input.items.slice(0, 5).map(x => x.split('×')[0])

  const volumes = {
    overview: `${input.name}，${input.tier}，一生${input.age}。`,
    cultivation: `境界止于${input.tier}。`,
    causality: big.length ? `生平大事：${big.join('；')}。` : '生平无大事可纪。',
    legacy: items.length ? `遗泽：${items.join('、')}。` : '身无长物。',
    records: friends.length ? `所知之人：${friends.join('、')}。` : '无记载。'
  }

  return {
    style: style.id,
    styleName: style.name,
    title: input.name + '传',
    volumes,
    fallback: true,
    note: '此卷由系统据残卷补录，非 AI 所撰。',
    at: Date.now()
  }
}

/** 把传记压成纯文本（导出 / 分享用） */
export function biographyText(bio) {
  if (!bio || !bio.volumes) return ''
  const v = bio.volumes
  const head = [bio.title, `笔法：${bio.styleName || ''}`]
  if (bio.note) head.push(bio.note)
  const body = [
    ['一、概览', v.overview],
    ['二、修行', v.cultivation],
    ['三、因果', v.causality],
    ['四、遗泽', v.legacy],
    ['五、纪事', v.records]
  ].filter(([, x]) => String(x || '').trim()).map(([k, x]) => `${k}\n${x}`)
  return head.join('\n') + '\n\n' + body.join('\n\n')
}
