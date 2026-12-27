import type { PdfArtifact } from '@/features/ide-react/context/pdf-artifact-context'
import { useEffect, useRef, useState } from 'react'
import { getJSON, postJSON } from '@/infrastructure/fetch-json'
import OLButton from '@/shared/components/ol/ol-button'

type Result<T> = ({ ok: true } & T) | { ok: false; error: { message: string } }
type Revision = { name: string; label: string }
type Job = {
  id: string
  status: 'running' | 'done' | 'error'
  stage: string
  fromSha: string
  toSha: string
  mainFile: string
  createdAt: string
  artifacts: string[]
  error?: { message: string }
}

type PanelProps = {
  projectId: string
  onPreview?: (artifact: PdfArtifact | null) => void
}

function pdf(api: string, job: Job) {
  return {
    url: api + '/jobs/' + job.id + '/artifact/diff.pdf',
    title:
      job.mainFile +
      ' · ' +
      job.fromSha.slice(0, 8) +
      ' → ' +
      job.toSha.slice(0, 8),
  }
}

export default function LatexDiffPanel({ projectId, onPreview }: PanelProps) {
  const api = '/latexdiff-api/' + projectId
  const previewWhenReady = useRef<string | null>(null)
  const [refs, setRefs] = useState<Revision[]>([])
  const [refsError, setRefsError] = useState('')
  const [fromRef, setFrom] = useState('')
  const [toRef, setTo] = useState('HEAD')
  const [files, setFiles] = useState<string[]>([])
  const [mainFile, setFile] = useState('')
  const [fileError, setFileError] = useState('')
  const [engine, setEngine] = useState('auto')
  const [job, setJob] = useState<Job>()
  const [log, setLog] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [jobId, setJobId] = useState(() => sessionStorage.getItem(api))
  const running = busy || job?.status === 'running'
  useEffect(() => {
    if (!job || previewWhenReady.current !== job.id || job.status === 'running')
      return
    previewWhenReady.current = null
    if (job.status === 'done' && job.artifacts.includes('diff.pdf'))
      onPreview?.(pdf(api, job))
  }, [job, onPreview, api])

  useEffect(() => {
    getJSON<Result<{ refs: Revision[] }>>(api + '/refs')
      .then(result => {
        if (!result.ok) {
          setRefsError(result.error.message)
          return
        }
        setRefs(result.refs)
        const previous = result.refs.filter(r =>
          /^[0-9a-f]{40}$/.test(r.name)
        )[1]
        if (previous) setFrom(current => current || previous.name)
      })
      .catch(() => setRefsError('Git 履歴を取得できませんでした。'))
  }, [api])

  useEffect(() => {
    let active = true
    setFiles([])
    setFileError('')
    if (!toRef) return
    const timer = setTimeout(() => {
      getJSON<Result<{ files: string[] }>>(
        api + '/tex-files?rev=' + encodeURIComponent(toRef)
      )
        .then(result => {
          if (!active) return
          if (!result.ok) {
            setFileError(result.error.message)
            return
          }
          const list = result.files
          setFiles(list)
          if (!list.length) setFileError('比較先に .tex ファイルがありません。')
          setFile(current =>
            list.includes(current)
              ? current
              : list.find(f => f === 'main.tex') || list[0] || ''
          )
        })
        .catch(() => {
          if (active) setFileError('ファイル一覧を取得できませんでした。')
        })
    }, 300)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [api, toRef])

  useEffect(() => {
    if (!jobId) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const result = await getJSON<Result<{ job: Job; logTail: string }>>(
          api + '/jobs/' + jobId
        )
        if (!active) return
        if (!result.ok) throw new Error()
        setJob(result.job)
        setLog(result.logTail)
        if (result.job.status === 'running') timer = setTimeout(poll, 1500)
      } catch {
        if (!active) return
        setJob(undefined)
        sessionStorage.removeItem(api)
        setError(
          '生成状況を取得できません。保存期間が過ぎた場合は再生成してください。'
        )
      }
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [api, jobId])

  async function start() {
    setBusy(true)
    setError('')
    try {
      const result = await postJSON<Result<{ job: Job }>>(api + '/jobs', {
        body: { fromRef, toRef, mainFile, engine },
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      previewWhenReady.current = result.job.id
      onPreview?.(null)
      setJob(result.job)
      setLog('')
      setJobId(result.job.id)
      sessionStorage.setItem(api, result.job.id)
    } catch {
      setError('差分生成を開始できませんでした。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="latexdiff-note small mb-3">
        タグまたはコミット ID を指定します。最新の編集を含めるには Git で fetch
        してください。
      </p>
      {refsError ? (
        <div role="alert" className="alert alert-warning">
          {refsError}
        </div>
      ) : (
        <>
          <fieldset disabled={running} className="row g-3 mb-3">
            <label className="col-sm-6">
              比較元
              <input
                list="latexdiff-refs"
                className="form-control mt-1"
                placeholder="タグまたはコミット ID"
                value={fromRef}
                onChange={e => setFrom(e.target.value.trim())}
              />
            </label>
            <label className="col-sm-6">
              比較先
              <input
                list="latexdiff-refs"
                className="form-control mt-1"
                placeholder="HEAD"
                value={toRef}
                onChange={e => setTo(e.target.value.trim())}
              />
            </label>
            <datalist id="latexdiff-refs">
              <option value="HEAD">最新のコミット</option>
              {refs.map(r => (
                <option key={r.name} value={r.name}>
                  {r.label}
                </option>
              ))}
            </datalist>
            <label className="col-sm-7">
              対象ファイル
              <select
                className="form-select mt-1"
                value={mainFile}
                onChange={e => setFile(e.target.value)}
              >
                {files.map(file => (
                  <option key={file}>{file}</option>
                ))}
              </select>
            </label>
            <label className="col-sm-5">
              コンパイラ
              <select
                className="form-select mt-1"
                value={engine}
                onChange={e => setEngine(e.target.value)}
              >
                <option value="auto">自動（原稿から推定）</option>
                {['pdflatex', 'uplatex', 'platex', 'xelatex', 'lualatex'].map(
                  name => (
                    <option key={name}>{name}</option>
                  )
                )}
              </select>
            </label>
          </fieldset>
          {fileError && (
            <p className="text-danger" role="alert">
              {fileError}
            </p>
          )}
          <OLButton
            className="latexdiff-generate"
            onClick={start}
            disabled={
              running || !fromRef || !toRef || !files.includes(mainFile)
            }
            isLoading={running}
            loadingLabel="生成中"
          >
            latexdiff を生成
          </OLButton>
        </>
      )}
      {error && (
        <p className="mt-2 text-danger" role="alert">
          {error}
        </p>
      )}
      {job && (
        <section className="mt-3 border-top pt-3">
          <strong
            role="status"
            className={job.error ? 'text-danger' : undefined}
          >
            {job.error?.message || (running ? job.stage : '差分を生成しました')}
          </strong>
          <p className="latexdiff-meta small my-2">
            {job.mainFile} · {new Date(job.createdAt).toLocaleString()} ·
            保存期間 7 日
          </p>
          <details className="small text-break mb-2">
            <summary>
              {job.fromSha.slice(0, 8)} → {job.toSha.slice(0, 8)}
            </summary>
            比較元 <code>{job.fromSha}</code>
            <br />
            比較先 <code>{job.toSha}</code>
          </details>
          <div className="d-flex flex-wrap gap-2 my-2">
            {onPreview && job.artifacts.includes('diff.pdf') && (
              <OLButton
                variant="secondary"
                size="sm"
                onClick={() => onPreview(pdf(api, job))}
              >
                差分 PDF を表示
              </OLButton>
            )}
            {job.artifacts
              .filter(name => !onPreview || name !== 'diff.pdf')
              .map(name => (
                <OLButton
                  key={name}
                  variant="secondary"
                  size="sm"
                  href={api + '/jobs/' + job.id + '/artifact/' + name}
                  target={name === 'diff.pdf' ? '_blank' : undefined}
                  rel="noreferrer"
                >
                  {name === 'diff.pdf' ? '差分 PDF を開く' : name}
                </OLButton>
              ))}
          </div>
          {log && (
            <details open={!!job.error}>
              <summary>実行ログ（末尾）</summary>
              <pre
                className="small mt-2 overflow-auto"
                style={{ maxHeight: 240 }}
              >
                {log}
              </pre>
            </details>
          )}
        </section>
      )}
    </>
  )
}
