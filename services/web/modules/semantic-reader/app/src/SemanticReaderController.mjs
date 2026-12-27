/**
 * semantic-reader モジュールの HTTP ハンドラです（issue #39: Semantic Reader 相当）。
 *
 * 提供する API（すべてプロジェクト読み取り権）:
 *   GET  /semantic-reader-api/:Project_id/bib        .bib の引用カード情報
 *   GET  /semantic-reader-api/:Project_id/toc        LaTeX 見出しから目次
 *   POST /semantic-reader-api/:Project_id/define     選択語のオンデマンド定義（LLM）
 *   POST /semantic-reader-api/:Project_id/skim       スキミングハイライト抽出（LLM）
 *   POST /semantic-reader-api/:Project_id/summary    引用の AI 要約（TLDR・LLM）
 *
 * LLM 呼び出しは既存 llm モジュールの基盤（lane 解決・予算ガード・chatText）を
 * 再利用します。UI はレールタブ（Semantic Reader）とソースエディタの引用ホバー。
 */
import { z } from 'zod'
import logger from '@overleaf/logger'
import Settings from '@overleaf/settings'
import { expressify } from '@overleaf/promise-utils'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'

import { getLLMFeatureFlags } from '../../../llm/app/src/LLMAdminController.mjs'
import { chatText, chatObject } from '../../../llm/app/src/LLMClient.mjs'
import { resolveModelLane } from '../../../llm/app/src/LLMChatController.mjs'
import { guardLLMCall } from '../../../llm/app/src/LLMBudget.mjs'

import {
  parseBibtex,
  parseTexHeadings,
  normalizeSkimItems,
} from './SemanticTextUtil.mjs'

const SKIM_SCHEMA = z.object({
  items: z.array(
    z.object({
      label: z.enum(['goal', 'method', 'result']),
      quote: z.string(),
    })
  ),
})

function allDocs(projectId) {
  return ProjectEntityHandler.promises.getAllDocs(projectId)
}

/** .bib ドキュメントを 1 本のテキストに束ねて BibTeX としてパースします。 */
async function bibEntries(projectId) {
  const docs = await allDocs(projectId)
  const entries = []
  for (const [path, value] of Object.entries(docs)) {
    if (/\.bib$/i.test(path) && value && Array.isArray(value.lines)) {
      entries.push(...parseBibtex(value.lines.join('\n')))
    }
  }
  return entries
}

/** LLM レーン解決（llm モジュールの共通経路）。失敗は例外。 */
async function llm(userId, modelRef) {
  if (!userId) {
    throw Object.assign(new Error('AI 機能にはログインが必要です'), {
      code: 'auth',
    })
  }
  if (!Settings.llm?.enabled) {
    throw Object.assign(new Error('LLM service is disabled'), {
      code: 'llm-disabled',
    })
  }
  const flags = await getLLMFeatureFlags()
  if (!flags.chatEnabled) {
    throw Object.assign(new Error('Chat feature is disabled'), {
      code: 'feature_disabled',
    })
  }
  const budget = await guardLLMCall(userId)
  const resolved = await resolveModelLane(userId, modelRef, 'chat')
  return { ...resolved, budget }
}

/** 想定内の失敗も 200 + {ok:false} で返し、フロントで message を直接表示します。 */
function fail(res, error, message) {
  return res.json({ ok: false, error, message })
}

export async function getBib(req, res) {
  const entries = await bibEntries(req.params.Project_id)
  res.json({ ok: true, entries })
}

export async function getToc(req, res) {
  const docs = await allDocs(req.params.Project_id)
  const toc = parseTexHeadings(docs)
  res.json({ ok: true, toc })
}

export async function define(req, res) {
  const userId = SessionManager.getLoggedInUserId(req.session)
  const projectId = req.params.Project_id
  const term = String(req.body?.term || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
  const context = String(req.body?.context || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000)
  if (!term) {
    return fail(res, 'bad-request', '定義したい語を選択するか入力してください')
  }
  let resolved
  try {
    resolved = await llm(userId, req.body?.model)
  } catch (err) {
    return fail(
      res,
      err?.code || 'llm-error',
      err?.message || 'LLM backend unavailable'
    )
  }
  try {
    const messages = [
      {
        role: 'user',
        content:
          'You are helping a researcher while reading a paper. Define the term/acronym below in context, ' +
          'in 2–3 short sentences. Answer in Japanese if the term or context is predominantly Japanese; otherwise answer in English. ' +
          'If it is an acronym, spell out the expansion when it is inferable from the context. Return ONLY the definition text.\n\n' +
          `TERM: ${term}\n` +
          (context ? `CONTEXT: ${context}\n` : ''),
      },
    ]
    const { text, usage } = await chatText(resolved.spec, messages, {
      maxOutputTokens: 400,
      temperature: 0.2,
      usageMeta: {
        userId,
        lane: resolved.lane,
        action: 'semantic-define',
        projectId,
      },
    })
    resolved.budget.record(usage?.outputTokens)
    res.json({
      ok: true,
      term,
      definition: String(text || '').trim(),
      model: resolved.model,
    })
  } catch (err) {
    logger.warn({ err }, '[semantic-reader] define failed')
    fail(res, err?.code || 'llm-error', err?.message || 'LLM request failed')
  }
}

export async function skim(req, res) {
  const userId = SessionManager.getLoggedInUserId(req.session)
  const projectId = req.params.Project_id
  const pdfText =
    typeof req.body?.text === 'string'
      ? req.body.text.slice(0, 200000).trim()
      : ''
  if (!pdfText) {
    return fail(res, 'no-document', 'PDF の本文を読み取れませんでした')
  }
  let resolved
  try {
    resolved = await llm(userId, req.body?.model)
  } catch (err) {
    return fail(
      res,
      err?.code || 'llm-error',
      err?.message || 'LLM backend unavailable'
    )
  }
  const messages = [
    {
      role: 'user',
      content:
        'You help a researcher skim a paper quickly. From the PDF text below, extract 8–14 key passages, each with one label: ' +
        '"goal" (research objective), "method" (methodology or novel approach), or "result" (key findings/results). ' +
        'Spread the passages across the paper. Each quote MUST be an exact contiguous substring of the source text (verbatim, ' +
        'without ellipses or edits; keep it under 300 characters; prefer prose over tables). ' +
        'Return JSON only: {"items":[{"label":"goal|method|result","quote":"..."}]}.\n\n' +
        `DOCUMENT:\n${pdfText}`,
    },
  ]
  try {
    let obj
    try {
      const r = await chatObject(resolved.spec, messages, SKIM_SCHEMA, {
        maxOutputTokens: 4000,
        temperature: 0.2,
        usageMeta: {
          userId,
          lane: resolved.lane,
          action: 'semantic-skim',
          projectId,
        },
      })
      resolved.budget.record(r.usage?.outputTokens)
      obj = r.object
    } catch (err) {
      // 構造化出力を頼れないバックエンド向けのフォールバック（素の JSON を要求）。
      if (!['llm-error', 'empty-response'].includes(err?.code)) throw err
      const retryBudget = await guardLLMCall(userId)
      const r2 = await chatText(resolved.spec, messages, {
        maxOutputTokens: 4000,
        temperature: 0.2,
        usageMeta: {
          userId,
          lane: resolved.lane,
          action: 'semantic-skim-fallback',
          projectId,
        },
      })
      retryBudget.record(r2.usage?.outputTokens)
      obj = r2.text
    }
    const items = normalizeSkimItems(obj, pdfText)
    res.json({ ok: true, items, model: resolved.model })
  } catch (err) {
    logger.warn({ err }, '[semantic-reader] skim failed')
    fail(res, err?.code || 'llm-error', err?.message || 'LLM request failed')
  }
}

export async function summary(req, res) {
  const userId = SessionManager.getLoggedInUserId(req.session)
  const projectId = req.params.Project_id
  const key = String(req.body?.key || '').trim()
  const entries = await bibEntries(projectId)
  const entry = entries.find(e => e.key === key)
  if (!entry) {
    return fail(res, 'not-found', `BibTeX エントリ '${key}' が見つかりません`)
  }
  let resolved
  try {
    resolved = await llm(userId, req.body?.model)
  } catch (err) {
    return fail(
      res,
      err?.code || 'llm-error',
      err?.message || 'LLM backend unavailable'
    )
  }
  try {
    const base = (
      `Title: ${entry.title || '(unknown)'}\n` +
      `Authors: ${entry.authors || '(unknown)'}\n` +
      (entry.venue ? `Venue: ${entry.venue}\n` : '') +
      (entry.year ? `Year: ${entry.year}\n` : '') +
      (entry.abstract ? `Abstract: ${entry.abstract}\n` : '')
    ).slice(0, 12000)
    const messages = [
      {
        role: 'user',
        content:
          'Write ONE-sentence "TL;DR" summary of the cited paper below for quick triage during literature review. ' +
          'If the language of the title/abstract is Japanese, answer in Japanese; otherwise English. ' +
          'Use only the supplied metadata. Do not infer unreported results. Return ONLY the sentence.\n\n' +
          base,
      },
    ]
    const { text, usage } = await chatText(resolved.spec, messages, {
      maxOutputTokens: 300,
      temperature: 0.2,
      usageMeta: {
        userId,
        lane: resolved.lane,
        action: 'semantic-summary',
        projectId,
      },
    })
    resolved.budget.record(usage?.outputTokens)
    res.json({
      ok: true,
      key,
      summary: String(text || '').trim(),
      model: resolved.model,
    })
  } catch (err) {
    logger.warn({ err }, '[semantic-reader] summary failed')
    fail(res, err?.code || 'llm-error', err?.message || 'LLM request failed')
  }
}

export default {
  getBib: expressify(getBib),
  getToc: expressify(getToc),
  define: expressify(define),
  skim: expressify(skim),
  summary: expressify(summary),
}
