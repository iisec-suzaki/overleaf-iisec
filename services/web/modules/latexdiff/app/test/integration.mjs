import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { createJobs } from '../src/LatexDiffJobs.mjs'

test('Compare git revisions with the isolated worker', async t => {
  const root = await fs.mkdtemp('/tmp/latexdiff-')
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const projectId = 'a'.repeat(24)
  const cwd = root + '/' + projectId
  await fs.mkdir(cwd)
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.email=test@example.org', '-c', 'user.name=test', ...args],
      { cwd }
    )
      .toString()
      .trim()
  git('init', '-q')
  const write = (path, data) => fs.writeFile(cwd + '/' + path, data)
  const commit = () => {
    git('add', '.')
    git('commit', '-qm', 'revision')
    return git('rev-parse', 'HEAD')
  }
  await write(
    'main.tex',
    String.raw`\documentclass{article}
\usepackage{paper}
\begin{document}
\input{section}
\end{document}
`
  )
  await write('section.tex', 'Old text.\n')
  await write('.latexmkrc', 'die "must not load";')
  await write('paper.sty', '\\ProvidesPackage{paper}\n')
  await write('diff.pdf', 'stale')
  const old = commit()
  git('tag', '-a', 'v1.0', '-m', 'old')
  await write('section.tex', 'New text.\n')
  await write('new.tex', 'new')
  const head = commit()
  git('tag', 'v1.1')
  const jobs = createJobs({
    gitReposDir: root,
    jobDataDir: root + '/results',
    queueDir: '/run/latexdiff',
  })
  assert.equal((await jobs.refs(projectId)).ok, true)
  assert.deepEqual((await jobs.files(projectId, 'v1.0')).files, [
    'main.tex',
    'section.tex',
  ])
  const options = {
    projectId,
    fromRef: 'v1.0',
    toRef: 'HEAD',
    mainFile: 'main.tex',
    engine: 'pdflatex',
  }
  async function compare(overrides = {}) {
    const result = await jobs.start({ ...options, ...overrides })
    assert.equal(result.ok, true, JSON.stringify(result))
    const jobId = result.job.id
    assert.equal(await jobs.get({ projectId: 'b'.repeat(24), jobId }), null)
    for (let i = 0; i < 120; i++) {
      const job = await jobs.get({ projectId, jobId })
      if (job.status !== 'running') {
        const dir = root + '/results/' + jobId
        const read = name => fs.readFile(dir + '/' + name, 'utf8')
        const log = await read('log.txt')
        assert.ok(
          log.includes(job.fromSha) &&
            log.includes(job.toSha) &&
            log.includes(job.createdAt)
        )

        return { job, read, log }
      }
      await sleep(500)
    }
    assert.fail('timeout')
  }
  assert.equal((await jobs.start({ ...options, fromRef: 'unknown' })).ok, false)
  const { job, read } = await compare()
  assert.equal(job.fromSha, old)
  assert.equal(job.toSha, head)
  assert.equal(job.status, 'done', await read('log.txt'))
  assert.match(await read('diff.tex'), /\\DIFadd\{New/)
  assert.match(await read('diff.pdf'), /^%PDF/)
  const tags = await compare({ toRef: 'v1.1' })
  assert.equal(tags.job.status, 'done', tags.log)
  assert.equal(tags.job.toSha, head)
  assert.match(
    (
      await compare({
        fromRef: old.slice(0, 8),
        toRef: head,
        mainFile: 'new.tex',
      })
    ).job.error.message,
    /比較元/
  )
  assert.match(
    (await compare({ mainFile: 'new.tex', fromRef: head, toRef: old })).job
      .error.message,
    /比較先/
  )
  await write(
    'paper.tex',
    String.raw`\documentclass[uplatex,dvipdfmx]{jsarticle}
\begin{document}
改訂前です。
\end{document}
`
  )
  const before = commit()
  await write(
    'paper.tex',
    (await fs.readFile(cwd + '/paper.tex', 'utf8')).replace('改訂前', '改訂後')
  )
  commit()
  const jp = await compare({
    mainFile: 'paper.tex',
    engine: 'uplatex',
    fromRef: before,
  })
  assert.equal(jp.job.status, 'done', jp.log.slice(-1800))
  await fs.mkdir(cwd + '/nested')
  const lua = String.raw`\documentclass{ltjsarticle}
\begin{document}
日本語の原稿です。
\end{document}
`
  await write('nested/main.tex', lua)
  const luaOld = commit()
  await write('nested/main.tex', lua.replace('原稿', '改訂版'))
  commit()
  const nested = await compare({
    fromRef: luaOld,
    mainFile: 'nested/main.tex',
    engine: 'auto',
  })
  assert.equal(nested.job.status, 'done', nested.log.slice(-1500))
  await write('section.tex', '\\unknowncommand')
  commit()
  const broken = await compare()
  assert.equal(broken.job.status, 'error')
  assert.deepEqual(broken.job.artifacts, ['diff.tex', 'log.txt'])
  assert.match(broken.log, /Undefined control sequence/)
  await fs.symlink('/etc/passwd', cwd + '/link')
  commit()
  const linked = await compare()
  assert.deepEqual(linked.job.artifacts, ['log.txt'])
  assert.match(linked.log, /リンク/)
  const expired = new Date(Date.now() - 8 * 86400000)
  const oldDir = root + '/results/' + job.id
  await fs.utimes(oldDir, expired, expired)
  await jobs.sweep()
  assert.equal(await jobs.get({ projectId, jobId: job.id }), null)
})
