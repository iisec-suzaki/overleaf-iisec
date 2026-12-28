/**
 * GitHub 同期（github-sync モジュール）のリンク済みリポジトリを、latexdiff の
 * 参照元として扱うヘルパです（issue #22 連携）。
 *
 * 読み取り専用の GitHub REST API だけで、ブランチ・タグ・コミットの一覧、
 * 参照解決、コミットのツリー取得、内容の取得を行います。書き込み API は使いません。
 */
import pLimit from 'p-limit'
import OError from '@overleaf/o-error'
import api from '../../../github-sync/app/src/GitHubApiClient.mjs'
import SyncStateManager from '../../../github-sync/app/src/SyncStateManager.mjs'
import TokenManager from '../../../github-sync/app/src/TokenManager.mjs'
import {
  InvalidTokenError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from '../../../github-sync/app/src/GitSyncErrors.mjs'
import { tarEntries } from './LatexDiffArchive.mjs'
import {
  isPlausibleRef,
  isSafeProjectPath,
  isSafeTexPath,
} from './LatexDiffUtil.mjs'

function enabled() {
  return process.env.GITHUB_SYNC_ENABLED?.toLowerCase() === 'true'
}

function userError(message) {
  return Object.assign(new Error(message), { latexDiffMessage: true })
}

function statusOf(err) {
  const info = OError.getFullInfo(err) || {}
  return Number.isInteger(info.status) ? info.status : null
}

function mapApiError(err) {
  if (
    err instanceof InvalidTokenError ||
    err?.name === 'InvalidTokenError'
  ) {
    return userError(
      'GitHub の認証が無効になりました。設定画面から GitHub を連携し直してください。'
    )
  }
  if (
    err instanceof PermissionDeniedError ||
    err instanceof RateLimitError
  ) {
    return userError(
      'GitHub API の権限または利用制限で取得できませんでした。時間をおいて再度お試しください。'
    )
  }
  if (err instanceof NotFoundError) {
    return userError('GitHub の情報が見つかりませんでした。')
  }
  const status = statusOf(err)
  return userError(
    'GitHub の情報を取得できませんでした。' +
      (status ? ` (HTTP ${status})` : '')
  )
}

async function loadContext(projectId, userId) {
  if (!enabled()) {
    throw userError('GitHub 同期が有効になっていません。')
  }
  if (!userId) {
    throw userError('GitHub 連携の参照にはログインが必要です。')
  }
  let state
  try {
    state = await SyncStateManager.getProjectState(projectId)
  } catch {
    throw userError('GitHub 連携の状態を取得できませんでした。')
  }
  if (!state?.repoFullName) {
    throw userError(
      'このプロジェクトは GitHub 連携されていません。GitHub の設定からリポジトリを同期してください。'
    )
  }
  let token
  try {
    token = await TokenManager.getUserToken(userId)
  } catch {
    throw userError(
      'GitHub 連携の認証情報がありません。設定画面から GitHub を連携してください。'
    )
  }
  return {
    token,
    repoFullName: state.repoFullName,
    defaultBranchName: state.defaultBranchName,
  }
}

function formatCommitLabel(date, message) {
  const firstLine = String(message || '').split(/\r?\n/)[0] || ''
  const day = typeof date === 'string' ? date.slice(0, 10) : ''
  return `${day} ${firstLine}`.trim().slice(0, 100)
}

function isRefNotFound(err) {
  const status = statusOf(err)
  return (
    err instanceof NotFoundError ||
    status === 404 ||
    status === 422
  )
}

function isRepoUnavailable(err) {
  const status = statusOf(err)
  return status === 404 || status === 409
}

export function createGitHubSource() {
  async function availability(projectId, userId) {
    if (!enabled()) {
      return { available: false, reason: 'GitHub 同期が有効になっていません。' }
    }
    if (!userId) {
      return { available: false, reason: 'GitHub 連携の参照にはログインが必要です。' }
    }
    let state
    try {
      state = await SyncStateManager.getProjectState(projectId)
    } catch {
      state = null
    }
    if (!state?.repoFullName) {
      return {
        available: false,
        reason:
          'このプロジェクトは GitHub 連携されていません。GitHub の設定からリポジトリを同期してください。',
      }
    }
    try {
      await TokenManager.getUserToken(userId)
    } catch {
      return {
        available: false,
        reason:
          'GitHub 連携の認証情報がありません。設定画面から GitHub を連携してください。',
      }
    }
    return { available: true }
  }

  async function refs(projectId, userId) {
    const { token, repoFullName, defaultBranchName } = await loadContext(
      projectId,
      userId
    )
    let branch = defaultBranchName
    if (!branch) {
      try {
        branch = (await api.getRepo(token, repoFullName)).default_branch || ''
      } catch (err) {
        throw mapApiError(err)
      }
    }
    const [gitRefs, commits] = await Promise.all([
      api.listRepositoryRefs(token, repoFullName).catch(err => {
        if (isRepoUnavailable(err)) return []
        throw mapApiError(err)
      }),
      branch
        ? api.listCommits(token, repoFullName, branch).catch(err => {
            if (isRepoUnavailable(err)) return []
            throw mapApiError(err)
          })
        : Promise.resolve([]),
    ])
    const result = []
    for (const ref of gitRefs) {
      if (typeof ref?.ref !== 'string') continue
      const isHead = ref.ref.startsWith('refs/heads/')
      const isTag = ref.ref.startsWith('refs/tags/')
      if (!isHead && !isTag) continue
      const name = isHead
        ? ref.ref.slice('refs/heads/'.length)
        : ref.ref.slice('refs/tags/'.length)
      if (!isPlausibleRef(name)) continue
      result.push({
        name,
        label: name,
        kind: isTag ? 'tag' : 'branch',
      })
    }
    for (const commit of commits) {
      if (!/^[0-9a-f]{40}$/.test(commit.sha || '')) continue
      result.push({
        name: commit.sha,
        label: formatCommitLabel(commit.date, commit.message),
        kind: 'commit',
      })
    }
    const previous = commits.find(
      commit =>
        /^[0-9a-f]{40}$/.test(commit.sha || '') &&
        commit.sha !== commits[0]?.sha
    )
    return {
      refs: result,
      defaultFrom: previous?.sha || '',
      defaultTo: 'HEAD',
    }
  }

  async function resolve(projectId, ref, userId) {
    if (!isPlausibleRef(ref)) return null
    const { token, repoFullName } = await loadContext(projectId, userId)
    try {
      const commit = await api.getCommit(token, repoFullName, ref)
      if (/^[0-9a-f]{40}$/.test(commit.sha || '')) return commit.sha
      return null
    } catch (err) {
      if (isRefNotFound(err)) return null
      throw mapApiError(err)
    }
  }

  async function files(projectId, resolvedSha, userId) {
    if (!/^[0-9a-f]{40}$/.test(String(resolvedSha))) {
      throw userError('GitHub のコミットを確認してください。')
    }
    const { token, repoFullName } = await loadContext(projectId, userId)
    try {
      const tree = await api.getTree(token, repoFullName, resolvedSha)
      if (tree.truncated) {
        throw userError(
          'GitHub リポジトリのファイル一覧が大きすぎます。対象を絞ってからお試しください。'
        )
      }
      return tree.entries.map(entry => entry.path).filter(isSafeTexPath)
    } catch (err) {
      if (err.latexDiffMessage) throw err
      throw mapApiError(err)
    }
  }

  async function archive(projectId, resolvedSha, userId) {
    if (!/^[0-9a-f]{40}$/.test(String(resolvedSha))) {
      throw userError('GitHub のコミットを確認してください。')
    }
    const { token, repoFullName } = await loadContext(projectId, userId)
    let tree
    try {
      tree = await api.getTree(token, repoFullName, resolvedSha)
    } catch (err) {
      throw mapApiError(err)
    }
    if (tree.truncated) {
      throw userError(
        'GitHub リポジトリのファイル一覧が大きすぎます。対象を絞ってからお試しください。'
      )
    }
    const entries = tree.entries.filter(entry =>
      isSafeProjectPath(entry.path)
    )
    const limit = pLimit(Number(api.maxConcurrency) || 5)
    try {
      const files = await Promise.all(
        entries.map(entry =>
          limit(async () => {
            const stream = await api.getBlobStream(
              token,
              repoFullName,
              resolvedSha,
              entry.path
            )
            const chunks = []
            for await (const chunk of stream) chunks.push(Buffer.from(chunk))
            return { path: entry.path, data: Buffer.concat(chunks) }
          })
        )
      )
      return await tarEntries(files)
    } catch (err) {
      if (err.latexDiffMessage) throw err
      throw mapApiError(err)
    }
  }

  return {
    id: 'github',
    available: availability,
    refs,
    resolve,
    files,
    archive,
  }
}
