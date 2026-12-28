/**
 * Overleaf の履歴（project-history / history-v1）を latexdiff の参照元として
 * 扱うためのヘルパです（issue #22 連携）。
 *
 * - 版は history の版番号（`v123`）と `latest` で指定します。
 * - 保存ラベル（History の Save this version）は同じ版番号に載せて候補に出します。
 * - ファイル一覧・アーカイブは project-history の version snapshot / 個別ファイル
 *   エンドポイントから取得します。
 */
import { fetchJson, fetchNothing, fetchStream } from '@overleaf/fetch-utils'
import { tarEntries } from './LatexDiffArchive.mjs'
import {
  isSafeProjectPath,
  isSafeTexPath,
  parseHistoryId,
  parseHistoryRef,
} from './LatexDiffUtil.mjs'

const MAX_VERSIONS = 30

function userError(message) {
  return Object.assign(new Error(message), { latexDiffMessage: true })
}

function formatHistoryDate(value) {
  if (!Number.isFinite(value)) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 16).replace('T', ' ')
}

async function readStream(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks)
}

export function createHistorySource({ historyUrl }) {
  if (typeof historyUrl !== 'string' || !historyUrl) {
    throw new Error('Overleaf history URL is not configured')
  }
  const base = `${historyUrl.replace(/\/+$/, '')}/project`

  async function latestVersion(projectId) {
    try {
      await fetchNothing(`${base}/${projectId}/flush`, { method: 'POST' })
      const data = await fetchJson(`${base}/${projectId}/version`)
      if (!Number.isInteger(data.version) || data.version < 0) {
        throw new Error('invalid history version')
      }
      return data.version
    } catch {
      throw userError(
        'Overleaf の履歴を取得できませんでした。履歴が有効なプロジェクトか確認してください。'
      )
    }
  }

  async function pathsAtVersion(projectId, version) {
    const data = await fetchJson(`${base}/${projectId}/paths/version/${version}`)
    return Array.isArray(data.paths) ? data.paths : []
  }

  async function fileBuffer(projectId, version, path) {
    const stream = await fetchStream(
      `${base}/${projectId}/version/${version}/${encodeURIComponent(path)}`
    )
    return await readStream(stream)
  }

  async function refs(projectId) {
    let latest
    try {
      latest = await latestVersion(projectId)
    } catch (err) {
      throw err
    }
    const [labels, updatesPayload] = await Promise.all([
      fetchJson(`${base}/${projectId}/labels`).catch(() => []),
      fetchJson(`${base}/${projectId}/updates?min_count=20`).catch(() => null),
    ])

    /** @type {Map<number, {comments: string[], timestamp: number, latest: boolean}>} */
    const info = new Map()
    const ensure = version => {
      let entry = info.get(version)
      if (!entry) {
        entry = { comments: [], timestamp: null, latest: false }
        info.set(version, entry)
      }
      return entry
    }
    for (const version of [latest]) {
      if (Number.isInteger(version) && version >= 0) {
        ensure(version).latest = true
      }
    }
    for (const label of Array.isArray(labels) ? labels : []) {
      if (!Number.isInteger(label?.version) || label.version < 0) continue
      if (label.version > latest) continue
      if (typeof label.comment === 'string' && label.comment.trim()) {
        ensure(label.version).comments.push(label.comment.trim().slice(0, 100))
      }
      ensure(label.version)
    }
    const updates = Array.isArray(updatesPayload?.updates)
      ? updatesPayload.updates
      : []
    for (const update of updates) {
      for (const version of [update?.fromV, update?.toV]) {
        if (Number.isInteger(version) && version >= 0 && version <= latest) {
          ensure(version)
        }
      }
      const timestamp = update?.meta?.end_ts ?? update?.meta?.start_ts
      if (
        Number.isInteger(update?.toV) &&
        Number.isInteger(timestamp) &&
        update.toV <= latest
      ) {
        ensure(update.toV).timestamp =
          ensure(update.toV).timestamp ?? timestamp
      }
    }

    const versions = [...info.keys()].sort((a, b) => b - a)
    const ordered =
      MAX_VERSIONS > 0
        ? [
            ...versions.filter(version => info.get(version).comments.length),
            ...versions.filter(version => !info.get(version).comments.length),
          ]
        : versions
    const shown = ordered.slice(0, MAX_VERSIONS)
    const refs = [
      { name: 'latest', label: `最新の版 (v${latest})`, kind: 'latest' },
    ]
    for (const version of shown) {
      const entry = info.get(version)
      const parts = [`v${version}`]
      if (entry.latest) parts.push('最新')
      if (entry.comments.length) {
        parts.push(entry.comments.join(' / '))
      } else {
        const date = formatHistoryDate(entry.timestamp)
        if (date) parts.push(date)
      }
      refs.push({
        name: `v${version}`,
        label: parts.join(' · '),
        kind: entry.comments.length ? 'label' : 'version',
      })
    }
    const previous = shown.find(version => version < latest)
    const defaultFrom =
      previous != null
        ? `v${previous}`
        : latest > 0
          ? `v${latest - 1}`
          : ''
    return { refs, defaultFrom, defaultTo: 'latest' }
  }

  async function resolve(projectId, ref) {
    const parsed = parseHistoryRef(ref)
    if (!parsed) return null
    let version
    try {
      version =
        parsed.kind === 'latest'
          ? await latestVersion(projectId)
          : parsed.version
      await pathsAtVersion(projectId, version)
    } catch (err) {
      if (err.latexDiffMessage) throw err
      return null
    }
    return `v${version}`
  }

  async function files(projectId, resolvedId) {
    if (!Number.isInteger(parseHistoryId(resolvedId))) {
      throw userError('比較先の版番号を確認してください。')
    }
    const version = parseHistoryId(resolvedId)
    try {
      const paths = await pathsAtVersion(projectId, version)
      return paths.filter(isSafeTexPath)
    } catch {
      throw userError('比較先のファイル一覧を履歴から取得できませんでした。')
    }
  }

  async function archive(projectId, resolvedId) {
    const version = parseHistoryId(resolvedId)
    if (!Number.isInteger(version)) {
      throw userError('履歴の版番号を確認してください。')
    }
    let snapshot
    try {
      snapshot = await fetchJson(`${base}/${projectId}/version/${version}`)
    } catch {
      throw userError('履歴の版のスナップショットを取得できませんでした。')
    }
    const files = []
    try {
      for (const [path, file] of Object.entries(snapshot?.files || {})) {
        if (!isSafeProjectPath(path)) continue
        const data = file?.data
        if (typeof data?.content === 'string') {
          files.push({ path, data: Buffer.from(data.content, 'utf8') })
        } else if (typeof data?.hash === 'string') {
          files.push({ path, data: await fileBuffer(projectId, version, path) })
        }
      }
    } catch {
      throw userError('履歴の版からファイルを取得できませんでした。')
    }
    return await tarEntries(files)
  }

  return {
    id: 'history',
    async available() {
      return { available: true }
    },
    refs,
    resolve,
    files,
    archive,
  }
}
