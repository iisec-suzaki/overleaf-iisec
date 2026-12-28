import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import Path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import {
  ARTIFACT_NAMES,
  ENGINES,
  isJobId,
  isPlausibleRef,
  isProjectId,
  isSafeTexPath,
  normalizeMarkupStyle,
  normalizeResultName,
  parseExtraArgs,
} from './LatexDiffUtil.mjs'

const run = promisify(execFile)
const ttl = 7 * 86400000
const fail = message => ({ ok: false, error: { message } })
const failMessage = message =>
  Object.assign(new Error(message), { latexDiffMessage: true })
const missingRepo =
  'Git 履歴がありません。Git 連携でプロジェクトを clone してから、もう一度お試しください。'

const SOURCE_ORDER = ['github', 'git', 'history']

function notAvailableReason(id) {
  if (id === 'github') return 'GitHub 同期が有効になっていません。'
  if (id === 'git') return missingRepo
  return 'Overleaf の履歴の参照先が設定されていません。'
}

function unresolvedMessage(sourceId, side) {
  const hint =
    sourceId === 'history'
      ? '版番号または latest'
      : sourceId === 'github'
        ? 'GitHub のブランチ名・タグ・コミット ID'
        : 'タグ名またはコミット ID'
  return `${side}を解決できません。${hint}を確認してください。`
}

function sourceStage(sourceId) {
  if (sourceId === 'history') return 'Overleaf 履歴を取得中'
  if (sourceId === 'github') return 'GitHub の履歴を取得中'
  return 'Git 履歴を取得中'
}

export function createJobs(
  { gitReposDir, jobDataDir, queueDir, historyUrl },
  logger = console
) {
  const running = new Set()
  let historySourcePromise = null
  let githubSourcePromise = null

  async function git(projectId, args, archive = false) {
    if (!isProjectId(projectId)) throw new Error('Invalid project')
    const repo = Path.join(gitReposDir, projectId, '.git')
    const { stdout } = await run('git', ['--git-dir', repo, ...args], {
      timeout: archive ? 60000 : 15000,
      maxBuffer: (archive ? 32 : 4) * 1024 * 1024,
      encoding: archive ? 'buffer' : 'utf8',
    })
    return stdout
  }
  async function gitAvailable(projectId) {
    if (!isProjectId(projectId)) return false
    try {
      const stat = await fs.stat(Path.join(gitReposDir, projectId, '.git'))
      return stat.isDirectory()
    } catch {
      return false
    }
  }
  async function gitResolve(projectId, ref) {
    if (!isPlausibleRef(ref)) return null
    const sha = await git(projectId, [
      'rev-parse',
      '--verify',
      '--end-of-options',
      ref + '^{commit}',
    ]).catch(() => '')
    return /^[0-9a-f]{40}$/.test(sha.trim()) ? sha.trim() : null
  }
  async function gitRefs(projectId) {
    if (!(await gitAvailable(projectId))) throw failMessage(missingRepo)
    try {
      const names = await git(projectId, [
        'for-each-ref',
        '--count=200',
        '--format=%(refname)',
        'refs/tags',
        'refs/heads',
      ])
      const commits = await git(projectId, [
        'log',
        '-30',
        '--format=%H%x00%as %s',
        'HEAD',
      ])
      const refs = []
      for (const fullName of names.split('\n').filter(Boolean)) {
        const kind = fullName.startsWith('refs/tags/')
          ? 'tag'
          : fullName.startsWith('refs/heads/')
            ? 'branch'
            : null
        if (!kind) continue
        const name = fullName.slice(
          kind === 'tag' ? 'refs/tags/'.length : 'refs/heads/'.length
        )
        if (!isPlausibleRef(name)) continue
        refs.push({ name, label: name, kind })
      }
      const commitShas = []
      for (const line of commits.trim().split('\n').filter(Boolean)) {
        const [name, label] = line.split('\0')
        if (!/^[0-9a-f]{40}$/.test(name || '')) continue
        commitShas.push(name)
        refs.push({ name, label: label?.slice(0, 100), kind: 'commit' })
      }
      return {
        refs,
        defaultFrom: commitShas[1] || '',
        defaultTo: 'HEAD',
      }
    } catch {
      throw failMessage(missingRepo)
    }
  }
  async function gitFiles(projectId, sha) {
    try {
      const tree = await git(projectId, ['ls-tree', '-rz', '--name-only', sha])
      return tree.split('\0').filter(isSafeTexPath)
    } catch {
      throw failMessage('比較先のファイル一覧を取得できませんでした。')
    }
  }
  async function gitArchive(projectId, sha) {
    return await git(projectId, ['archive', '--format=tar', sha], true)
  }
  const gitSource = {
    id: 'git',
    gitAvailable,
    refs: gitRefs,
    async resolve(projectId, ref) {
      try {
        return await gitResolve(projectId, ref)
      } catch {
        return null
      }
    },
    files: gitFiles,
    archive: gitArchive,
  }

  async function getHistorySource() {
    if (!historyUrl) throw failMessage(notAvailableReason('history'))
    if (!historySourcePromise) {
      historySourcePromise = import('./LatexDiffHistory.mjs').then(module =>
        module.createHistorySource({ historyUrl })
      )
    }
    return await historySourcePromise
  }
  async function getGitHubSource() {
    if (process.env.GITHUB_SYNC_ENABLED?.toLowerCase() !== 'true') {
      throw failMessage(notAvailableReason('github'))
    }
    if (!githubSourcePromise) {
      githubSourcePromise = import('./LatexDiffGitHub.mjs').then(module =>
        module.createGitHubSource()
      )
    }
    return await githubSourcePromise
  }
  async function sourceFor(id) {
    if (id === 'git') return gitSource
    if (id === 'history') return await getHistorySource()
    if (id === 'github') return await getGitHubSource()
    throw failMessage('参照元を確認してください。')
  }
  async function sourceDescriptors(projectId, userId) {
    const gitOk = await gitAvailable(projectId).catch(() => false)
    let github = { available: false, reason: notAvailableReason('github') }
    if (process.env.GITHUB_SYNC_ENABLED?.toLowerCase() === 'true') {
      try {
        const source = await getGitHubSource()
        github = await source.available(projectId, userId)
      } catch (err) {
        logger.warn({ err }, '[latexdiff] GitHub availability check failed')
        github = {
          available: false,
          reason: 'GitHub の状態を取得できませんでした。',
        }
      }
    }
    const historyAvailable = Boolean(historyUrl)
    const list = [
      { id: 'github', label: 'GitHub 同期', ...github },
      {
        id: 'git',
        label: 'Git リポジトリ (Git Bridge)',
        available: gitOk,
        reason: gitOk ? undefined : notAvailableReason('git'),
      },
      {
        id: 'history',
        label: 'Overleaf 内部履歴',
        available: historyAvailable,
        reason: historyAvailable ? undefined : notAvailableReason('history'),
      },
    ]
    return list.sort(
      (a, b) =>
        SOURCE_ORDER.indexOf(a.id) - SOURCE_ORDER.indexOf(b.id)
    )
  }
  async function selectSource(requested, projectId, userId) {
    const sources = await sourceDescriptors(projectId, userId)
    if (requested && requested !== 'auto') {
      const meta = sources.find(source => source.id === requested)
      if (!meta) throw failMessage('参照元を確認してください。')
      if (!meta.available) {
        throw failMessage(meta.reason || notAvailableReason(meta.id))
      }
      return { id: meta.id, sources, candidates: [meta.id] }
    }
    const candidates = SOURCE_ORDER.filter(
      id => sources.find(source => source.id === id)?.available
    )
    if (!candidates.length) {
      throw failMessage(
        '参照できる履歴がありません。GitHub 連携または Git 連携を設定してください。'
      )
    }
    return { id: candidates[0], sources, candidates }
  }

  async function refs(projectId, userId, requestedSource = 'auto') {
    if (!isProjectId(projectId)) return fail('Invalid project')
    let selection
    try {
      selection = await selectSource(requestedSource, projectId, userId)
    } catch (err) {
      return fail(err.latexDiffMessage ? err.message : '参照元を確認してください。')
    }
    const { sources, candidates } = selection
    let lastMessage = '履歴を取得できませんでした。'
    for (const id of candidates) {
      try {
        const source = await sourceFor(id)
        const result = await source.refs(projectId, userId)
        return {
          ok: true,
          source: id,
          sources,
          refs: result.refs,
          defaultFrom: result.defaultFrom,
          defaultTo: result.defaultTo,
        }
      } catch (err) {
        lastMessage = err.latexDiffMessage
          ? err.message
          : '履歴を取得できませんでした。'
        if (candidates.length === 1) {
          return { ...fail(lastMessage), source: id, sources }
        }
        logger.warn({ err, source: id }, '[latexdiff] refs failed, trying next source')
      }
    }
    return { ...fail(lastMessage), sources }
  }

  async function files(projectId, ref, userId, requestedSource = 'auto') {
    if (!isProjectId(projectId)) return fail('Invalid project')
    try {
      const { candidates, sources } = await selectSource(
        requestedSource,
        projectId,
        userId
      )
      const sourceId = candidates[0]
      const source = await sourceFor(sourceId)
      const resolved = await source.resolve(projectId, ref, userId)
      if (!resolved) {
        return {
          ...fail(unresolvedMessage(sourceId, '比較先')),
          source: sourceId,
          sources,
        }
      }
      const list = await source.files(projectId, resolved, userId)
      return { ok: true, files: list, source: sourceId, sources }
    } catch (err) {
      return fail(
        err.latexDiffMessage
          ? err.message
          : '比較先のファイル一覧を取得できませんでした。'
      )
    }
  }

  async function sweep() {
    for (const [root, age] of [
      [jobDataDir, ttl],
      [queueDir, 3600000],
    ]) {
      for (const id of await fs.readdir(root).catch(err => {
        if (err.code === 'ENOENT') return []
        throw err
      })) {
        if (!isJobId(id)) continue
        const path = Path.join(root, id)
        const stat = await fs.lstat(path).catch(() => null)
        if (stat?.isDirectory() && Date.now() - stat.mtimeMs > age)
          await fs.rm(path, { recursive: true, force: true })
      }
    }
  }

  async function save(job) {
    const file = Path.join(jobDataDir, job.id, 'meta.json')
    await fs.writeFile(file + '.tmp', JSON.stringify(job))
    await fs.rename(file + '.tmp', file)
  }
  async function execute(job, source, userId) {
    const dir = Path.join(jobDataDir, job.id)
    const queue = Path.join(queueDir, job.id)
    const log = Path.join(dir, 'log.txt')
    try {
      await fs.writeFile(
        log,
        job.createdAt +
          ' ' +
          job.fromSha +
          ' -> ' +
          job.toSha +
          ' ' +
          job.mainFile +
          '\n'
      )
      await fs.mkdir(queue, { mode: 0o700 })
      job.stage = '参照元の履歴を取得中'
      await save(job)
      for (const [side, sha] of [
        ['old', job.fromSha],
        ['new', job.toSha],
      ]) {
        const tar = await source.archive(job.projectId, sha, userId)
        await fs.writeFile(Path.join(queue, side + '.tar'), tar)
      }
      await fs.writeFile(Path.join(queue, 'request.json'), JSON.stringify(job))
      await fs.writeFile(Path.join(queue, 'ready'), '')
      job.stage = '差分と PDF を生成中'
      await save(job)
      const start = Date.now()
      while (true) {
        const data = await fs
          .readFile(Path.join(queue, 'result.json'), 'utf8')
          .catch(err => {
            if (err.code !== 'ENOENT') throw err
            return null
          })
        if (data) {
          const { error } = JSON.parse(data)
          if (error) job.error = { message: error }
          break
        }
        if (
          Date.now() - start > 460000 ||
          (Date.now() - start > 15000 &&
            (await fs.stat(Path.join(queue, 'ready')).catch(() => false)))
        ) {
          job.error = {
            message:
              '差分生成がタイムアウトしました。latexdiff サービスの稼働状況を確認してください。',
          }
          break
        }
        await sleep(500)
      }
      await fs.appendFile(
        log,
        await fs.readFile(Path.join(queue, 'log.txt')).catch(() => '')
      )
      for (const name of ['diff.tex', 'diff.pdf']) {
        if (job.error && name === 'diff.pdf') continue
        await fs
          .copyFile(Path.join(queue, name), Path.join(dir, name))
          .catch(err => {
            if (!job.error || err.code !== 'ENOENT') throw err
          })
      }
    } catch (err) {
      logger.error({ err, jobId: job.id, source: job.source }, 'latexdiff failed')
      let message
      if (
        err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ||
        err.code === 'LATEXDIFF_ARCHIVE_TOO_LARGE'
      ) {
        message =
          job.source === 'git'
            ? 'Git アーカイブが 32 MiB を超えました。'
            : 'アーカイブが 32 MiB を超えました。'
      } else if (err.latexDiffMessage) {
        message = err.message
      } else if (job.source === 'git') {
        message = 'Git 履歴の取得または差分生成に失敗しました。'
      } else {
        message = '参照元の履歴の取得または差分生成に失敗しました。'
      }
      job.error = { message }
    } finally {
      await fs
        .rm(queue, { recursive: true, force: true })
        .catch(err => logger.error({ err }, 'latexdiff cleanup failed'))
    }
    if (job.error) await fs.appendFile(log, job.error.message + '\n')
    job.status = job.error ? 'error' : 'done'
    const names = await fs.readdir(dir)
    job.artifacts = ARTIFACT_NAMES.filter(name => names.includes(name))
    await save(job)
  }
  async function start({
    projectId,
    userId,
    fromRef,
    toRef,
    mainFile,
    engine,
    name,
    style,
    extraArgs,
    source: requestedSource = 'auto',
  }) {
    if (
      !isProjectId(projectId) ||
      !isSafeTexPath(mainFile) ||
      !ENGINES.includes(engine)
    )
      return fail('対象の .tex ファイルとコンパイラを確認してください。')
    if (running.size)
      return fail('別の差分を生成中です。しばらくしてからお試しください。')
    running.add(projectId)
    let launched = false
    try {
      const { candidates } = await selectSource(
        requestedSource,
        projectId,
        userId
      )
      const sourceId = candidates[0]
      const source = await sourceFor(sourceId)
      const fromSha = await source.resolve(projectId, fromRef, userId)
      const toSha = await source.resolve(projectId, toRef, userId)
      if (!fromSha || !toSha)
        return fail(
          unresolvedMessage(sourceId, !fromSha ? '比較元' : '比較先')
        )
      const id = randomBytes(16).toString('hex')
      const cleanName = normalizeResultName(name)
      const markupStyle = normalizeMarkupStyle(style)
      const extraOptions = parseExtraArgs(
        extraArgs === undefined ? '--no-del' : extraArgs
      )
      if (!markupStyle || extraOptions === null) {
        return fail('表示スタイルまたは追加の latexdiff 引数を確認してください。')
      }
      const job = {
        id,
        projectId,
        source: sourceId,
        fromSha,
        toSha,
        fromRef,
        toRef,
        mainFile,
        engine,
        style: markupStyle,
        ...(extraOptions.length ? { extraOptions } : {}),
        createdAt: new Date().toISOString(),
        status: 'running',
        stage: sourceStage(sourceId),
        artifacts: [],
        ...(cleanName ? { name: cleanName } : {}),
      }
      await fs.mkdir(Path.join(jobDataDir, id), {
        recursive: true,
        mode: 0o700,
      })
      await save(job)
      launched = true
      execute(job, source, userId)
        .catch(err => logger.error({ err }, 'latexdiff job failed'))
        .finally(() => running.delete(projectId))
      return { ok: true, job }
    } catch (err) {
      return fail(
        err.latexDiffMessage
          ? err.message
          : '参照元の履歴を取得できませんでした。'
      )
    } finally {
      if (!launched) running.delete(projectId)
    }
  }
  async function get({ projectId, jobId }) {
    if (!isJobId(jobId)) return null
    const raw = await fs
      .readFile(Path.join(jobDataDir, jobId, 'meta.json'), 'utf8')
      .catch(() => null)
    if (!raw) return null
    const job = JSON.parse(raw)
    const age = Date.now() - Date.parse(job.createdAt)
    if (job.projectId !== projectId || age > ttl) return null
    if (job.status === 'running' && age > 600000) {
      job.status = 'error'
      job.error = { message: '処理が中断されました。再実行してください。' }
    }
    return job
  }
  async function list(projectId) {
    if (!isProjectId(projectId)) return []
    let entries
    try {
      entries = await fs.readdir(jobDataDir, { withFileTypes: true })
    } catch (err) {
      if (err.code === 'ENOENT') return []
      throw err
    }
    const jobs = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !isJobId(entry.name)) continue
      const raw = await fs
        .readFile(Path.join(jobDataDir, entry.name, 'meta.json'), 'utf8')
        .catch(() => null)
      if (!raw) continue
      let job
      try {
        job = JSON.parse(raw)
      } catch {
        continue
      }
      if (job?.projectId !== projectId) continue
      const age = Date.now() - Date.parse(job.createdAt)
      if (!Number.isFinite(age) || age > ttl) continue
      if (job.status === 'running') continue
      jobs.push({
        id: job.id,
        projectId: job.projectId,
        source: job.source,
        fromSha: job.fromSha,
        toSha: job.toSha,
        fromRef: job.fromRef,
        toRef: job.toRef,
        mainFile: job.mainFile,
        engine: job.engine,
        style: job.style || 'CFONT',
        ...(job.extraOptions ? { extraOptions: job.extraOptions } : {}),
        name: job.name,
        createdAt: job.createdAt,
        status: job.status,
        artifacts: job.artifacts || [],
        ...(job.error ? { error: job.error } : {}),
      })
    }
    return jobs
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 20)
  }
  async function rename({ projectId, jobId, name }) {
    if (!isJobId(jobId)) return fail('保存結果が見つかりません。')
    const job = await get({ projectId, jobId })
    if (!job) return fail('保存期間が切れたか、保存結果が見つかりません。')
    const cleanName = normalizeResultName(name)
    if (cleanName) job.name = cleanName
    else delete job.name
    await save(job)
    return { ok: true, job }
  }
  async function remove({ projectId, jobId }) {
    if (!isJobId(jobId)) return fail('保存結果が見つかりません。')
    const job = await get({ projectId, jobId })
    if (!job) return fail('保存期間が切れたか、保存結果が見つかりません。')
    if (job.status === 'running') {
      return fail('生成中の結果はまだ削除できません。')
    }
    await fs.rm(Path.join(jobDataDir, jobId), { recursive: true, force: true })
    await fs
      .rm(Path.join(queueDir, jobId), { recursive: true, force: true })
      .catch(() => {})
    return { ok: true }
  }
  return { refs, files, start, get, list, sweep, rename, remove }
}
