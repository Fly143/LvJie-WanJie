// 死亡结算与往生录展示
//
// 流程：寿元将尽（警告）→ 连续 3 回合后判定死亡 → 生成传记 → 展示五卷 → 选择
// 引擎层（event.js）只负责判定并置 EV.death 标记，弹窗与选择在这里。

import { generateBiography, biographyText, BIO_STYLES, getBioStyle, randomBioStyle, BIO_VOLUMES } from '../engine/biography.js'
import { openModal, closeModal } from './modals.js'
import { t } from '../engine/i18n.js'
import { resolveKeyByRole } from '../engine/event.js'
import { settleLife, beatRecord } from '../engine/board.js'
import { biographyShareImage } from './share.js'
import { esc } from '../engine/util.js'

const VOLUME_KEYS = [
  ['overview', 'bioOverview'],
  ['cultivation', 'bioCultivation'],
  ['causality', 'bioCausality'],
  ['legacy', 'bioLegacy'],
  ['records', 'bioRecords']
]

// 传记属「记述」类工作，用 chronicler 角色的 Key（未配置则回退到当前选中）
function pickKey(S) {
  return resolveKeyByRole(S, 'chronicler')
}

/** 每回合渲染后调用：检测到死亡标记则弹结算窗（只弹一次） */
export async function maybeShowDeath(app, api) {
  const S = app && app.S
  const EV = app && app.EV
  if (!S || !EV) return
  if (!(EV.death && EV.death.ready)) return
  if (EV._deathShown) return
  EV._deathShown = true

  // 已有传记则直接展示；否则异步生成（失败走模板兜底，不会空白）
  let bio = S.death && S.death.bio
  if (!bio) {
    bio = await generateBiography(S, { keyObj: pickKey(S) })
    if (S.death) S.death.bio = bio
    try { api.save() } catch (e) { /* ignore */ }
  }
  showBio(app, api, bio)
}

function showBio(app, api, bio) {
  const S = app.S
  const v = bio.volumes || {}
  const body = VOLUME_KEYS
    .filter(([k]) => String(v[k] || '').trim())
    .map(([k, label]) => `
      <h4 style="margin:14px 0 4px">${esc(t(label))}</h4>
      <div style="font-size:13px;line-height:1.7;white-space:pre-wrap">${esc(v[k])}</div>`)
    .join('')

  openModal(`
    <h2 style="margin-bottom:2px">${esc(bio.title || t('bioDefaultTitle'))}</h2>
    <div style="font-size:12px;color:var(--dim);margin-bottom:4px">
      ${esc(t('bioStyle'))}：${esc(bio.styleName || '')}${bio.fallback ? ' · ' + esc(t('bioFallback')) : ''}
    </div>
    ${body || `<div class="empty">${t('bioEmpty')}</div>`}
    <div class="btn-row" style="margin-top:16px;flex-wrap:wrap">
      <button class="btn btn-sm" id="bio-rewrite" type="button">${t('bioRewrite')}</button>
      <button class="btn btn-sm" id="bio-share" type="button">${t('shareBtn')}</button>
      <button class="btn btn-sm" id="bio-export" type="button">${t('bioExport')}</button>
      <button class="btn btn-gold" id="bio-end" type="button">${t('bioEnd')}</button>
      <button class="btn" id="bio-later" type="button">${t('bioLater')}</button>
    </div>
  `)

  const rw = document.getElementById('bio-rewrite')
  if (rw) rw.onclick = async () => {
    rw.disabled = true
    rw.textContent = t('bioGenerating')
    const next = await generateBiography(S, { style: randomBioStyle(), keyObj: pickKey(S) })
    if (S.death) S.death.bio = next
    try { api.save() } catch (e) { /* ignore */ }
    showBio(app, api, next)
  }

  const sh = document.getElementById('bio-share')
  if (sh) sh.onclick = () => {
    try {
      const url = biographyShareImage(bio)
      const a = document.createElement('a')
      a.href = url
      a.download = (bio.title || 'biography') + '.png'
      a.click()
      api.toast(t('shareSaved'))
    } catch (e) {
      api.toast(t('shareFail'))
    }
  }

  const ex = document.getElementById('bio-export')
  if (ex) ex.onclick = () => {
    try {
      const text = biographyText(bio)
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = (bio.title || 'biography') + '.txt'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 3000)
      api.toast(t('bioExported'))
    } catch (e) {
      api.toast(t('bioExportFail'))
    }
  }

  const end = document.getElementById('bio-end')
  if (end) end.onclick = () => {
    // 结算生涯榜（成绩只增不减，跨存档保留）
    try {
      const rec = beatRecord(S)
      settleLife(S)
      if (rec.bestTier || rec.longestLife || rec.mostFriends || rec.mostDao) {
        api.toast(t('boardNewRecord'))
      }
    } catch (e) { /* ignore */ }
    S.ended = true
    if (app.EV) app.EV.ended = true
    try { api.save() } catch (e) { /* ignore */ }
    closeModal()
    api.toast(t('bioEnded'))
    try { api.refreshAll() } catch (e) { /* ignore */ }
  }

  const later = document.getElementById('bio-later')
  if (later) later.onclick = () => {
    closeModal()
    // 保留 S.death.pending：玩家仍可查看传记，但不会推进新回合
  }
}

/** 手动查看当前存档的传记（状态页入口用） */
export function viewBiography(app, api) {
  const S = app && app.S
  if (!S) return
  const bio = (S.death && S.death.bio) || null
  if (!bio) {
    api.toast(t('bioNone'))
    return
  }
  showBio(app, api, bio)
}

export { BIO_STYLES, getBioStyle }
