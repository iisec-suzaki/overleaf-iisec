import fs from 'node:fs/promises'
import Path from 'node:path'
import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'
import AuthorizationManager from '../../../../app/src/Features/Authorization/AuthorizationManager.mjs'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'
import HttpErrorHandler from '../../../../app/src/Features/Errors/HttpErrorHandler.mjs'
import { createJobs } from './LatexDiffJobs.mjs'
import { isAllowedArtifact, isProjectId } from './LatexDiffUtil.mjs'

export function createController() {
  const jobs = createJobs(
    { ...Settings.latexDiff, historyUrl: Settings.apis.project_history.url },
    logger
  )
  const dir = Settings.latexDiff.jobDataDir
  setInterval(
    () =>
      jobs
        .sweep()
        .catch(err => logger.error({ err }, 'latexdiff sweep failed')),
    3600000
  ).unref()

  function authorize(handler) {
    return (req, res, next) => {
      async function handle() {
        const { project_id: projectId, job_id: jobId } = req.params
        if (!isProjectId(projectId)) return HttpErrorHandler.notFound(req, res)
        const userId = SessionManager.getLoggedInUserId(req.session)
        if (
          !userId ||
          !(await AuthorizationManager.promises.canUserReadProject(
            userId,
            projectId,
            null
          ))
        )
          return HttpErrorHandler.forbidden(req, res)
        res.set('Cache-Control', 'private, no-store')
        return handler(req, res, { projectId, jobId, userId })
      }
      handle().catch(next)
    }
  }
  return {
    page: authorize((req, res, { projectId }) =>
      res.render(Path.resolve(import.meta.dirname, '../views/latexdiff.pug'), {
        project_id: projectId,
      })
    ),
    refs: authorize(async (req, res, { projectId, userId }) =>
      res.json(await jobs.refs(projectId, userId, req.query.source))
    ),
    files: authorize(async (req, res, { projectId, userId }) =>
      res.json(
        await jobs.files(
          projectId,
          req.query.rev ?? 'HEAD',
          userId,
          req.query.source
        )
      )
    ),
    start: authorize(async (req, res, { projectId, userId }) => {
      const {
        fromRef,
        toRef,
        mainFile,
        engine = 'auto',
        source,
        name,
        style,
        extraArgs,
      } = req.body ?? {}
      const result = await jobs.start({
        projectId,
        userId,
        fromRef,
        toRef,
        mainFile,
        engine,
        source,
        name,
        style,
        extraArgs,
      })
      res.status(result.ok ? 201 : 200).json(result)
    }),
    rename: authorize(async (req, res, { projectId, jobId }) => {
      const result = await jobs.rename({
        projectId,
        jobId,
        name: req.body?.name,
      })
      res.json(result)
    }),
    remove: authorize(async (req, res, { projectId, jobId }) => {
      const result = await jobs.remove({ projectId, jobId })
      res.json(result)
    }),
    list: authorize(async (req, res, { projectId }) =>
      res.json({ ok: true, jobs: await jobs.list(projectId) })
    ),
    status: authorize(async (req, res, key) => {
      const job = await jobs.get(key)
      if (!job) return HttpErrorHandler.notFound(req, res)
      let logTail = ''
      if (job.artifacts.includes('log.txt')) {
        const file = await fs.open(Path.join(dir, job.id, 'log.txt'))
        try {
          const { size } = await file.stat()
          const { buffer } = await file.read(
            Buffer.alloc(Math.min(size, 8192)),
            0,
            Math.min(size, 8192),
            Math.max(0, size - 8192)
          )
          logTail = buffer.toString()
        } finally {
          await file.close()
        }
      }
      res.json({ ok: true, job, logTail })
    }),
    artifact: authorize(async (req, res, key) => {
      const job = await jobs.get(key)
      const { name } = req.params
      if (!isAllowedArtifact(name) || !job?.artifacts.includes(name))
        return HttpErrorHandler.notFound(req, res)
      res.set('X-Content-Type-Options', 'nosniff')
      res.set('Content-Security-Policy', "default-src 'none'; sandbox")
      res.set(
        'Content-Disposition',
        (name === 'diff.pdf' ? 'inline' : 'attachment') +
          '; filename="' +
          name +
          '"'
      )
      res.type(name === 'diff.pdf' ? 'application/pdf' : 'text/plain')
      res.sendFile(Path.join(dir, job.id, name))
    }),
  }
}
