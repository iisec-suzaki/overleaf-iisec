/**
 * semantic-reader モジュールのルート登録です（issue #39）。
 * すべて webRouter（セッション Cookie 認証 + CSRF）に載せています。
 */
import logger from '@overleaf/logger'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'
import SemanticReaderController from './SemanticReaderController.mjs'

const read = AuthorizationMiddleware.ensureUserCanReadProject

export default {
  apply(webRouter) {
    webRouter.get(
      '/semantic-reader-api/:Project_id/bib',
      read,
      SemanticReaderController.getBib
    )
    webRouter.get(
      '/semantic-reader-api/:Project_id/toc',
      read,
      SemanticReaderController.getToc
    )
    webRouter.post(
      '/semantic-reader-api/:Project_id/define',
      read,
      SemanticReaderController.define
    )
    webRouter.post(
      '/semantic-reader-api/:Project_id/skim',
      read,
      SemanticReaderController.skim
    )
    webRouter.post(
      '/semantic-reader-api/:Project_id/summary',
      read,
      SemanticReaderController.summary
    )
    logger.debug({}, '[semantic-reader] routes registered')
  },
}
