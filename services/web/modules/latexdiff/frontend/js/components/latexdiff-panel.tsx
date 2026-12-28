import type { PdfArtifact } from '@/features/ide-react/context/pdf-artifact-context'
import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteJSON, getJSON, postJSON } from '@/infrastructure/fetch-json'
import OLButton from '@/shared/components/ol/ol-button'
import LatexDiffOptionsModal from './latexdiff-options-modal'
import {
  loadLatexDiffOptions,
  saveLatexDiffOptions,
  type LatexDiffOptions,
} from '@/shared/utils/latex-diff-options'

type Result<T> = ({ ok: true } & T) | { ok: false; error: { message: string } }
type SavedJobsResult =
  | { ok: true; jobs: Job[] }
  | { ok: false; error: { message: string } }
type Source = {
  id: string
  label: string
  available: boolean
  reason?: string
}
type Revision = { name: string; label: string; kind?: string }
type RefsResult =
  | {
      ok: true
      source: string
      sources: Source[]
      refs: Revision[]
      defaultFrom?: string
      defaultTo?: string
    }
  | { ok: false; error: { message: string }; sources?: Source[]; source?: string }
type Job = {
  id: string
  status: 'running' | 'done' | 'error'
  stage: string
  source?: string
  fromSha: string
  toSha: string
  mainFile: string
  createdAt: string
  artifacts: string[]
  name?: string
  error?: { message: string }
}

type PanelProps = {
  projectId: string
  onPreview?: (artifact: PdfArtifact | null) => void
}

const GROUP_ORDER = ['latest', 'tag', 'branch', 'label', 'version', 'commit']
const SOURCE_LABELS: Record<string, string> = {
  github: 'GitHub 同期',
  git: 'Git リポジトリ (Git Bridge)',
  history: 'Overleaf 内部履歴',
}

function revisionGroups(refs: Revision[], source: string) {
  const groups = new Map<string, Revision[]>()
  for (const ref of refs) {
    const kind = ref.kind || (source === 'history' ? 'version' : 'commit')
    if (!groups.has(kind)) groups.set(kind, [])
    groups.get(kind)!.push(ref)
  }
  if (source && source !== 'history' && !groups.has('latest')) {
    groups.set('latest', [
      { name: 'HEAD', label: '最新のコミット', kind: 'latest' },
    ])
  }
  const kindLabel = (kind: string) =>
    (
      ({
        latest: source === 'history' ? '最新の版' : '最新のコミット',
        tag: 'タグ',
        branch: 'ブランチ',
        label: 'タグ',
        version: '履歴の版',
        commit: 'コミット',
      }) as Record<string, string>
    )[kind] || 'その他'
  return GROUP_ORDER.filter(kind => groups.has(kind)).map(kind => ({
    label: kindLabel(kind),
    items: groups.get(kind)!,
  }))
}

function pdf(api: string, job: Job) {
  return {
    url: api + '/jobs/' + job.id + '/artifact/diff.pdf',
    title:
      job.name ||
      job.mainFile +
        ' · ' +
        job.fromSha.slice(0, 8) +
        ' → ' +
        job.toSha.slice(0, 8),
  }
}

function displayJobName(job: Job) {
  return (
    job.name ||
    job.mainFile +
      ' · ' +
      job.fromSha.slice(0, 8) +
      ' → ' +
      job.toSha.slice(0, 8)
  )
}

export default function LatexDiffPanel({ projectId, onPreview }: PanelProps) {
  const api = '/latexdiff-api/' + projectId
  const previewWhenReady = useRef<string | null>(null)
  const loadedSource = useRef<string | null>(null)
  const [sources, setSources] = useState<Source[]>([])
  const [options, setOptions] = useState<LatexDiffOptions>(() =>
    loadLatexDiffOptions(projectId)
  )
  const [showOptions, setShowOptions] = useState(false)
  const [source, setSource] = useState('')
  const [refs, setRefs] = useState<Revision[]>([])
  const [refsError, setRefsError] = useState('')
  const [fromRef, setFrom] = useState('')
  const [toRef, setTo] = useState('')
  const [fromCustom, setFromCustom] = useState(false)
  const [toCustom, setToCustom] = useState(false)
  const [files, setFiles] = useState<string[]>([])
  const [mainFile, setFile] = useState('')
  const [fileError, setFileError] = useState('')
  const [engine, setEngine] = useState('auto')
  const [job, setJob] = useState<Job>()
  const [nextName, setNextName] = useState('')
  const [resultName, setResultName] = useState('')
  const [nameError, setNameError] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [savedJobs, setSavedJobs] = useState<Job[]>([])
  const [savedError, setSavedError] = useState('')
  const [removingSaved, setRemovingSaved] = useState<string | null>(null)
  const [log, setLog] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [jobId, setJobId] = useState(() => sessionStorage.getItem(api))
  const running = busy || job?.status === 'running'
  useEffect(() => {
    setNameError('')
    setResultName(job?.name || '')
  }, [job?.id, job?.name])
  const refreshSaved = useCallback(async () => {
    try {
      const result = await getJSON<SavedJobsResult>(api + '/jobs')
      if (result.ok) {
        setSavedJobs(result.jobs)
        setSavedError('')
      } else {
        setSavedError(result.error.message)
      }
    } catch {
      setSavedError('保存された結果を取得できませんでした。')
    }
  }, [api])
  useEffect(() => {
    void refreshSaved()
    const timer = setInterval(() => void refreshSaved(), 5000)
    return () => clearInterval(timer)
  }, [refreshSaved])
  useEffect(() => {
    if (!job || previewWhenReady.current !== job.id || job.status === 'running')
      return
    previewWhenReady.current = null
    if (job.status === 'done' && job.artifacts.includes('diff.pdf'))
      onPreview?.(pdf(api, job))
  }, [job, onPreview, api])

  useEffect(() => {
    if (source && loadedSource.current === source) return
    let active = true
    const query = source ? '?source=' + encodeURIComponent(source) : ''
    getJSON<RefsResult>(api + '/refs' + query)
      .then(result => {
        if (!active) return
        if (!result.ok) {
          if (result.sources?.length) setSources(result.sources)
          setRefs([])
          setRefsError(result.error.message)
          return
        }
        setSources(result.sources)
        loadedSource.current = result.source
        setSource(result.source)
        setRefs(result.refs)
        setRefsError('')
        setFromCustom(false)
        setToCustom(false)
        setFrom(result.defaultFrom || '')
        setTo(result.defaultTo || (result.source === 'history' ? 'latest' : 'HEAD'))
      })
      .catch(() => {
        if (active) setRefsError('参照元の履歴を取得できませんでした。')
      })
    return () => {
      active = false
    }
  }, [api, source])

  function changeSource(next: string) {
    loadedSource.current = null
    setSource(next)
    setRefs([])
    setRefsError('')
    setFrom('')
    setTo('')
    setFromCustom(false)
    setToCustom(false)
    setFiles([])
    setFileError('')
  }

  useEffect(() => {
    let active = true
    setFiles([])
    setFileError('')
    if (!source || !toRef) return
    const timer = setTimeout(() => {
      getJSON<Result<{ files: string[] }>>(
        api +
          '/tex-files?rev=' +
          encodeURIComponent(toRef) +
          '&source=' +
          encodeURIComponent(source)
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
  }, [api, source, toRef])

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
        else void refreshSaved()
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
  }, [api, jobId, refreshSaved])

  async function start() {
    setBusy(true)
    setError('')
    try {
      const result = await postJSON<Result<{ job: Job }>>(api + '/jobs', {
        body: {
          source,
          fromRef,
          toRef,
          mainFile,
          engine,
          name: nextName,
          style: options.style,
          extraArgs: options.extraArgs,
        },
      })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      previewWhenReady.current = result.job.id
      onPreview?.(null)
      setJob(result.job)
      setLog('')
      setNextName('')
      setJobId(result.job.id)
      sessionStorage.setItem(api, result.job.id)
    } catch {
      setError('差分生成を開始できませんでした。')
    } finally {
      setBusy(false)
    }
  }

  async function saveName() {
    if (!job) return
    setSavingName(true)
    setNameError('')
    try {
      const result = await postJSON<Result<{ job: Job }>>(
        api + '/jobs/' + job.id + '/rename',
        { body: { name: resultName } }
      )
      if (!result.ok) {
        setNameError(result.error.message)
        return
      }
      setJob(result.job)
      void refreshSaved()
    } catch {
      setNameError('名前を保存できませんでした。')
    } finally {
      setSavingName(false)
    }
  }

  async function removeResult() {
    if (!job || job.status === 'running') return
    if (!window.confirm('保存した差分結果を削除しますか？')) return
    setDeleting(true)
    setError('')
    try {
      const result = await deleteJSON<
        { ok: boolean; error?: { message: string } }
      >(api + '/jobs/' + job.id)
      if (!result.ok) {
        setError(result.error?.message || '結果を削除できませんでした。')
        return
      }
      setJob(undefined)
      setJobId(null)
      setLog('')
      setResultName('')
      setNameError('')
      sessionStorage.removeItem(api)
      onPreview?.(null)
      await refreshSaved()
    } catch {
      setError('結果を削除できませんでした。')
    } finally {
      setDeleting(false)
    }
  }

  async function removeSaved(saved: Job) {
    if (!window.confirm('保存された差分結果を削除しますか？')) return
    setRemovingSaved(saved.id)
    setError('')
    try {
      const result = await deleteJSON<
        { ok: boolean; error?: { message: string } }
      >(api + '/jobs/' + saved.id)
      if (!result.ok) {
        setError(result.error?.message || '結果を削除できませんでした。')
        return
      }
      if (job?.id === saved.id) {
        setJob(undefined)
        setJobId(null)
        setLog('')
        setResultName('')
        setNameError('')
        sessionStorage.removeItem(api)
        onPreview?.(null)
      }
      await refreshSaved()
    } catch {
      setError('結果を削除できませんでした。')
    } finally {
      setRemovingSaved(null)
    }
  }

  function openSaved(saved: Job) {
    setJob(saved)
    setLog('')
    setResultName(saved.name || '')
    setJobId(saved.id)
    sessionStorage.setItem(api, saved.id)
  }

  const note =
    source === 'history'
      ? 'Overleaf 内部履歴の版番号（v123 / latest）またはタグ（保存ラベル）を選びます。'
      : source === 'github'
        ? 'GitHub のブランチ・タグ・コミット ID を指定します。'
        : 'タグまたはコミット ID を指定します。最新の編集を含めるには Git で fetch してください。'
  const placeholderFrom =
    source === 'history'
      ? '版番号 (v123)'
      : source === 'github'
        ? 'ブランチ・タグ・コミット ID'
        : 'タグまたはコミット ID'
  const placeholderTo = source === 'history' ? 'latest' : 'HEAD'
  const labelFor = (sourceId?: string) =>
    sources.find(item => item.id === sourceId)?.label ||
    SOURCE_LABELS[sourceId || ''] ||
    sourceId ||
    ''
  const groups = revisionGroups(refs, source)
  const hasFromValue =
    fromCustom || groups.some(group => group.items.some(r => r.name === fromRef))
  const hasToValue =
    toCustom || groups.some(group => group.items.some(r => r.name === toRef))
  const chooseFrom = (next: string) => {
    if (next === '__custom__') {
      setFromCustom(true)
      setFrom('')
    } else {
      setFromCustom(false)
      setFrom(next)
    }
  }
  const chooseTo = (next: string) => {
    if (next === '__custom__') {
      setToCustom(true)
      setTo('')
    } else {
      setToCustom(false)
      setTo(next)
    }
  }

  return (
    <>
      {sources.length > 0 && (
        <label className="d-block small mb-3">
          参照元
          <select
            className="form-select mt-1"
            value={source}
            disabled={running}
            onChange={e => changeSource(e.target.value)}
          >
            {sources.map(item => (
              <option
                key={item.id}
                value={item.id}
                disabled={!item.available}
                title={item.reason}
              >
                {item.label}
                {item.available ? '' : `（利用不可）`}
              </option>
            ))}
          </select>
        </label>
      )}
      <OLButton
        className="latexdiff-options-button w-100 mb-2"
        variant="secondary"
        size="sm"
        onClick={() => setShowOptions(true)}
        disabled={running}
      >
        表示スタイル・引数（{options.style}
        {options.extraArgs.trim() ? ' + 追加引数' : ''}）
      </OLButton>
      <p className="latexdiff-note small mb-3">{note}</p>
      {refsError ? (
        <div role="alert" className="alert alert-warning">
          {refsError}
        </div>
      ) : (
        <>
          <fieldset disabled={running} className="row g-3 mb-3">
            <label className="col-sm-6">
              比較元
              <select
                className="form-select mt-1"
                value={fromCustom ? '__custom__' : hasFromValue ? fromRef : ''}
                onChange={e => chooseFrom(e.target.value)}
              >
                {!fromCustom && !hasFromValue && (
                  <option value="" disabled>
                    比較元を選択してください
                  </option>
                )}
                {groups.map(group => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map(item => (
                      <option key={item.name} value={item.name}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="__custom__">ID・版番号を直接入力…</option>
              </select>
              {fromCustom && (
                <input
                  className="form-control mt-1"
                  placeholder={placeholderFrom}
                  value={fromRef}
                  onChange={e => setFrom(e.target.value.trim())}
                />
              )}
            </label>
            <label className="col-sm-6">
              比較先
              <select
                className="form-select mt-1"
                value={toCustom ? '__custom__' : hasToValue ? toRef : ''}
                onChange={e => chooseTo(e.target.value)}
              >
                {!toCustom && !hasToValue && (
                  <option value="" disabled>
                    比較先を選択してください
                  </option>
                )}
                {groups.map(group => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map(item => (
                      <option key={item.name} value={item.name}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="__custom__">ID・版番号を直接入力…</option>
              </select>
              {toCustom && (
                <input
                  className="form-control mt-1"
                  placeholder={placeholderTo}
                  value={toRef}
                  onChange={e => setTo(e.target.value.trim())}
                />
              )}
            </label>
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
            <label className="col-12">
              結果の名前（任意）
              <input
                className="form-control mt-1"
                placeholder="例: 12/28 面談から 12/28 夜までの差分"
                maxLength={120}
                value={nextName}
                onChange={e => setNextName(e.target.value)}
              />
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
          <div className="d-flex justify-content-between align-items-start gap-2">
            <strong
              role="status"
              className={job.error ? 'text-danger' : undefined}
            >
              {job.error?.message || (running ? job.stage : '差分を生成しました')}
            </strong>
            <button
              type="button"
              className="btn btn-sm btn-link text-danger p-0 latexdiff-delete"
              aria-label="保存した差分結果を削除"
              title="保存した差分結果を削除"
              onClick={removeResult}
              disabled={running || deleting}
            >
              ✕
            </button>
          </div>
          <label className="d-block small mt-2 mb-1">
            結果の名前（任意）
            <span className="d-flex gap-2 mt-1">
              <input
                className="form-control"
                placeholder="例: 12/28 面談から 12/28 夜までの差分"
                maxLength={120}
                value={resultName}
                onChange={e => setResultName(e.target.value)}
                disabled={savingName}
              />
              <button
                type="button"
                className="btn btn-secondary text-nowrap"
                onClick={saveName}
                disabled={savingName || resultName === (job.name || '')}
              >
                {savingName ? '保存中…' : '保存'}
              </button>
            </span>
            {nameError && (
              <span className="text-danger d-block mt-1" role="alert">
                {nameError}
              </span>
            )}
          </label>
          <p className="latexdiff-meta small my-2">
            {labelFor(job.source) && `${labelFor(job.source)} · `}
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
      {(savedJobs.length > 0 || savedError) && (
        <section className="mt-3 border-top pt-3 latexdiff-saved">
          <strong className="d-block small mb-2">
            保存された結果（共同編集者も閲覧できます）
          </strong>
          {savedError && (
            <p className="text-danger small my-2" role="alert">
              {savedError}
            </p>
          )}
          <ul className="list-unstyled mb-0">
            {savedJobs.map(saved => (
              <li
                key={saved.id}
                className="latexdiff-saved-item border-top pt-2 mt-2"
              >
                <div className="d-flex justify-content-between align-items-start gap-2">
                  <button
                    type="button"
                    className="btn btn-link p-0 text-start latexdiff-saved-name"
                    onClick={() => openSaved(saved)}
                  >
                    <strong>{displayJobName(saved)}</strong>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-link text-danger p-0 latexdiff-delete"
                    aria-label="保存された差分結果を削除"
                    title="保存された差分結果を削除"
                    onClick={() => removeSaved(saved)}
                    disabled={removingSaved === saved.id}
                  >
                    ✕
                  </button>
                </div>
                <p className="latexdiff-meta small my-1">
                  {labelFor(saved.source)} · {saved.mainFile} ·{' '}
                  {new Date(saved.createdAt).toLocaleString()} ·{' '}
                  {saved.status === 'error' ? '生成に失敗' : '保存期間 7 日'}
                </p>
                <div className="d-flex flex-wrap gap-2 mt-1">
                  {saved.artifacts.includes('diff.pdf') &&
                    (onPreview ? (
                      <OLButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onPreview(pdf(api, saved))}
                      >
                        差分 PDF を表示
                      </OLButton>
                    ) : (
                      <OLButton
                        variant="secondary"
                        size="sm"
                        href={
                          api +
                          '/jobs/' +
                          saved.id +
                          '/artifact/diff.pdf'
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        差分 PDF を開く
                      </OLButton>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <LatexDiffOptionsModal
        show={showOptions}
        options={options}
        onHide={() => setShowOptions(false)}
        onSave={next => {
          setOptions(next)
          saveLatexDiffOptions(projectId, next)
        }}
      />
    </>
  )
}
