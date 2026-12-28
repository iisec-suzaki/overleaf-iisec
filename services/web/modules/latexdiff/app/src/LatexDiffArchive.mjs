/**
 * 履歴・GitHub など Git 以外の参照元から取得したファイルを、latexdiff
 * worker が読む tar アーカイブへまとめるヘルパです（issue #22 連携）。
 * Git Bridge の `git archive` と同じ 32 MiB 上限を守ります。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import Path from 'node:path'
import { isSafeProjectPath } from './LatexDiffUtil.mjs'

const ARCHIVE_LIMIT = 32 * 1024 * 1024
const TOO_LARGE = 'アーカイブが 32 MiB を超えました。'

function archiveTooLarge() {
  return Object.assign(new Error(TOO_LARGE), {
    code: 'LATEXDIFF_ARCHIVE_TOO_LARGE',
    latexDiffMessage: true,
  })
}

/** tar の終了待ちで stdout を溜め、32 MiB を超えたら殺して打ち切ります。 */
function runTar(dir, paths) {
  return new Promise((resolve, reject) => {
    const proc = spawn('tar', ['-C', dir, '--null', '-T', '-', '-cf', '-'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const chunks = []
    let size = 0
    let stderr = ''
    let settled = false
    const finish = err => {
      if (settled) return
      settled = true
      if (err) reject(err)
      else resolve(Buffer.concat(chunks))
    }
    proc.stdout.on('data', chunk => {
      size += chunk.length
      if (size > ARCHIVE_LIMIT) {
        proc.kill('SIGKILL')
        finish(archiveTooLarge())
      } else {
        chunks.push(chunk)
      }
    })
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8')
    })
    proc.on('error', err => finish(err))
    proc.on('close', code => {
      if (settled) return
      if (code === 0) finish()
      else finish(new Error(stderr || `tar failed (${code})`))
    })
    proc.stdin.on('error', () => {}) // tar 側が先に落ちた場合の EPIPE を無視
    proc.stdin.end(paths.map(p => p + '\0').join(''))
  })
}

/**
 * `{ path, data }` の配列から tar バッファを作ります。
 * パスは `isSafeProjectPath` を通るものだけを書き出し、エントリが重複しても
 * 後勝ちで上書きします。一時ディレクトリは終了時に消します。
 */
export async function tarEntries(entries) {
  const seen = new Set()
  const paths = []
  const dir = await fs.mkdtemp(Path.join(os.tmpdir(), 'latexdiff-source-'))
  let total = 0
  try {
    for (const entry of entries) {
      if (!entry || !isSafeProjectPath(entry.path) || seen.has(entry.path)) {
        continue
      }
      seen.add(entry.path)
      const data = Buffer.isBuffer(entry.data)
        ? entry.data
        : Buffer.from(entry.data ?? '')
      total += data.length
      if (total > ARCHIVE_LIMIT) throw archiveTooLarge()
      const target = Path.resolve(dir, ...entry.path.split('/'))
      if (!target.startsWith(dir + Path.sep)) continue
      await fs.mkdir(Path.dirname(target), { recursive: true })
      await fs.writeFile(target, data, { mode: 0o644 })
      paths.push(entry.path)
    }
    if (!paths.length) return Buffer.alloc(0)
    return await runTar(dir, paths)
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export { ARCHIVE_LIMIT, TOO_LARGE }
