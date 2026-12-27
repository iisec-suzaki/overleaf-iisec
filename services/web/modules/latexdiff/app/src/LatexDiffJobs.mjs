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
} from './LatexDiffUtil.mjs'

const run = promisify(execFile)
const ttl = 7 * 86400000
const fail = message => ({ ok: false, error: { message } })
const missingRepo =
  'Git 履歴がありません。Git 連携でプロジェクトを clone してから、もう一度お試しください。'

export function createJobs(
  { gitReposDir, jobDataDir, queueDir },
  logger = console
) {
  const running = new Set()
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
  async function resolve(projectId, ref) {
    if (!isPlausibleRef(ref)) return null
    const sha = await git(projectId, [
      'rev-parse',
      '--verify',
      '--end-of-options',
      ref + '^{commit}',
    ]).catch(() => '')
    return /^[0-9a-f]{40}$/.test(sha.trim()) ? sha.trim() : null
  }
  async function refs(projectId) {
    try {
      const names = await git(projectId, [
        'for-each-ref',
        '--count=200',
        '--format=%(refname:short)',
        'refs/tags',
        'refs/heads',
      ])
      const commits = await git(projectId, [
        'log',
        '-30',
        '--format=%H%x00%as %s',
        'HEAD',
      ])
      const refs = names
        .split('\n')
        .filter(isPlausibleRef)
        .map(name => ({ name, label: name }))
      for (const line of commits.trim().split('\n')) {
        const [name, label] = line.split('\0')
        refs.push({ name, label: label?.slice(0, 100) })
      }
      return { ok: true, refs }
    } catch {
      return fail(missingRepo)
    }
  }
  async function files(projectId, ref) {
    const sha = await resolve(projectId, ref)
    if (!sha)
      return fail(
        '比較先を解決できません。タグ名またはコミット ID を確認してください。'
      )
    const tree = await git(projectId, ['ls-tree', '-rz', '--name-only', sha])
    return { ok: true, files: tree.split('\0').filter(isSafeTexPath) }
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
  async function execute(job) {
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
      for (const [side, sha] of [
        ['old', job.fromSha],
        ['new', job.toSha],
      ]) {
        const tar = await git(
          job.projectId,
          ['archive', '--format=tar', sha],
          true
        )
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
      logger.error({ err, jobId: job.id }, 'latexdiff failed')
      job.error = {
        message:
          err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
            ? 'Git アーカイブが 32 MiB を超えました。'
            : 'Git 履歴の取得または差分生成に失敗しました。',
      }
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
  async function start({ projectId, fromRef, toRef, mainFile, engine }) {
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
      const fromSha = await resolve(projectId, fromRef)
      const toSha = await resolve(projectId, toRef)
      if (!fromSha || !toSha)
        return fail(
          (!fromSha ? '比較元' : '比較先') +
            'を解決できません。タグ名またはコミット ID を確認してください。'
        )
      const id = randomBytes(16).toString('hex')
      const job = {
        id,
        projectId,
        fromSha,
        toSha,
        fromRef,
        toRef,
        mainFile,
        engine,
        createdAt: new Date().toISOString(),
        status: 'running',
        stage: 'Git 履歴を取得中',
        artifacts: [],
      }
      await fs.mkdir(Path.join(jobDataDir, id), {
        recursive: true,
        mode: 0o700,
      })
      await save(job)
      launched = true
      execute(job)
        .catch(err => logger.error({ err }, 'latexdiff job failed'))
        .finally(() => running.delete(projectId))
      return { ok: true, job }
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
  return { refs, files, start, get, sweep }
}
