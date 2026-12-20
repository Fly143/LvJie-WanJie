// 分享图：把往生录 / 生涯成绩渲染成 PNG，供玩家保存与分享
//
// 用 Canvas 2D 绘制，不依赖任何外部库。
// 尺寸按常见分享图比例（750×1000），导出 PNG dataURL。
//
// 注意：Canvas 在 Node 测试环境不可用，所以本模块把「排版数据」与「绘制」
// 分开：buildShareLayout 是纯函数（可测），drawShareImage 依赖 Canvas。

import { biographyText } from '../engine/biography.js'
import { boardView } from '../engine/board.js'
import { ageLabel } from '../engine/util.js'

export const SHARE_W = 750
export const SHARE_H = 1000

/** 主题：深色宣纸感（与游戏暗色主题一致） */
const THEME = {
  bg: '#141821',
  panel: '#1b2230',
  border: '#2c3648',
  text: '#e6e9ef',
  dim: '#8b95a8',
  accent: '#d9b45a',
  rule: '#33405a'
}

/** 中文字体回退链（Canvas 需要具体字体名） */
const FONT = '"Noto Serif SC","Source Han Serif SC","Songti SC",STSong,serif'

/**
 * 把传记排成行（纯函数，可测）。
 * @returns {{title:string, meta:string, blocks:Array<{head:string, lines:string[]}>}}
 */
export function buildShareLayout(bio, opts = {}) {
  if (!bio || !bio.volumes) return null
  const maxChars = Math.max(8, Math.round(Number(opts.maxChars) || 26))
  const blocks = []
  const order = [
    ['overview', '概览'],
    ['cultivation', '修行'],
    ['causality', '因果'],
    ['legacy', '遗泽'],
    ['records', '纪事']
  ]
  for (const [k, label] of order) {
    const text = String(bio.volumes[k] || '').trim()
    if (!text) continue
    blocks.push({ head: label, lines: wrapCJK(text, maxChars) })
  }
  const metaBits = []
  if (bio.styleName) metaBits.push(`笔法 · ${bio.styleName}`)
  if (bio.fallback) metaBits.push('据残卷补录')
  return {
    title: String(bio.title || '往生录'),
    meta: metaBits.join('　'),
    blocks,
    note: bio.note || ''
  }
}

/**
 * 生涯榜排版（纯函数，可测）。
 */
export function buildBoardLayout(board, opts = {}) {
  const v = boardView(null)
  const maxChars = Math.max(8, Math.round(Number(opts.maxChars) || 26))
  return {
    title: '生涯榜',
    meta: `历经 ${v.totalLives} 世　落笔 ${v.totalTurns} 回合`,
    blocks: v.rows.map(r => ({
      head: labelOf(r.id),
      lines: wrapCJK(`${r.value}${r.holder ? '　' + r.holder : ''}`, maxChars)
    })),
    note: ''
  }
}

function labelOf(id) {
  return { bestTier: '最高境界', longestLife: '最长寿命', mostFriends: '最多同伴', mostDao: '最多道途' }[id] || id
}

/**
 * 中日韩文本按「字」换行（不能用空格，中文没有词间空格）。
 * 半角字符按 0.5 字宽计算，避免英文/数字被硬断。
 */
export function wrapCJK(text, maxChars) {
  const s = String(text == null ? '' : text).replace(/\r\n?/g, '\n')
  if (s === '') return []   // 纯空串不产生空行（但文本中间的 \n\n 仍保留为空行）
  const out = []
  for (const para of s.split('\n')) {
    if (!para) { out.push(''); continue }
    let line = ''
    let w = 0
    for (const ch of para) {
      const cw = /[\x00-\xff]/.test(ch) ? 0.5 : 1
      if (w + cw > maxChars && line) {
        out.push(line)
        line = ch
        w = cw
      } else {
        line += ch
        w += cw
      }
    }
    if (line) out.push(line)
  }
  return out
}

/**
 * 绘制并返回 PNG dataURL。
 * 依赖浏览器 Canvas；在非浏览器环境会抛错（调用方需捕获）。
 */
export function drawShareImage(layout, opts = {}) {
  if (typeof document === 'undefined') throw new Error('分享图需要浏览器环境')
  const W = SHARE_W
  const H = SHARE_H
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 Canvas 上下文')

  // 背景
  ctx.fillStyle = THEME.bg
  ctx.fillRect(0, 0, W, H)
  // 内框
  ctx.strokeStyle = THEME.border
  ctx.lineWidth = 2
  ctx.strokeRect(28, 28, W - 56, H - 56)

  let y = 108

  // 标题
  ctx.fillStyle = THEME.accent
  ctx.font = `600 46px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText(layout.title, W / 2, y)
  y += 44

  // 元信息
  if (layout.meta) {
    ctx.fillStyle = THEME.dim
    ctx.font = `22px ${FONT}`
    ctx.fillText(layout.meta, W / 2, y)
    y += 34
  }

  // 分隔线
  ctx.strokeStyle = THEME.rule
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(80, y)
  ctx.lineTo(W - 80, y)
  ctx.stroke()
  y += 36

  // 正文块
  ctx.textAlign = 'left'
  const maxBlocks = 5
  for (const b of (layout.blocks || []).slice(0, maxBlocks)) {
    if (y > H - 160) break
    ctx.fillStyle = THEME.accent
    ctx.font = `500 26px ${FONT}`
    ctx.fillText(b.head, 84, y)
    y += 34
    ctx.fillStyle = THEME.text
    ctx.font = `22px ${FONT}`
    for (const line of (b.lines || []).slice(0, 5)) {
      if (y > H - 140) break
      ctx.fillText(line, 84, y)
      y += 32
    }
    y += 14
  }

  // 页脚
  ctx.textAlign = 'center'
  ctx.fillStyle = THEME.dim
  ctx.font = `18px ${FONT}`
  const foot = layout.note || '旅界 · LvJie'
  ctx.fillText(foot.slice(0, 40), W / 2, H - 64)

  return canvas.toDataURL('image/png')
}

/** 触发浏览器下载 */
export function downloadShareImage(dataUrl, filename) {
  if (typeof document === 'undefined') throw new Error('分享图需要浏览器环境')
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = String(filename || 'share.png')
  a.click()
}

/** 传记 → 分享图 dataURL（一步到位） */
export function biographyShareImage(bio, opts = {}) {
  const layout = buildShareLayout(bio, opts)
  if (!layout) throw new Error('传记内容为空')
  return drawShareImage(layout, opts)
}

/** 生涯榜 → 分享图 dataURL */
export function boardShareImage(opts = {}) {
  return drawShareImage(buildBoardLayout(null, opts), opts)
}

export { biographyText, ageLabel }
