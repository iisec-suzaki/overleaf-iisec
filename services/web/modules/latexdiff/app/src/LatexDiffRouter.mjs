import Settings from '@overleaf/settings'
import AuthenticationController from '../../../../app/src/Features/Authentication/AuthenticationController.mjs'
import { createController } from './LatexDiffController.mjs'

export default {
  apply(webRouter) {
    if (!Settings.latexDiff) return
    const login = AuthenticationController.requireLogin()
    const controller = createController()
    const api = '/latexdiff-api/:project_id'
    webRouter.get('/latexdiff/:project_id', login, controller.page)
    webRouter.get(api + '/refs', login, controller.refs)
    webRouter.get(api + '/tex-files', login, controller.files)
    webRouter.post(api + '/jobs', login, controller.start)
    webRouter.get(api + '/jobs', login, controller.list)
    webRouter.post(api + '/jobs/:job_id/rename', login, controller.rename)
    webRouter.delete(api + '/jobs/:job_id', login, controller.remove)
    webRouter.get(api + '/jobs/:job_id', login, controller.status)
    webRouter.get(
      api + '/jobs/:job_id/artifact/:name',
      login,
      controller.artifact
    )
  },
}
