/**
 * Overleaf CE モジュール latexdiff のエントリーポイントです（issue #22）。
 *
 * CE のモジュール機構（settings.defaults.js の moduleImportSequence）から
 * 読み込まれ、webRouter へ LaTeX Diff 用のルート（ページ + JSON API）を登録します。
 * メニュー項目（`menubarExtraComponents` の latexdiff-menu-command）とは独立で、
 * ルートだけこのモジュールが持ちます。
 *
 * @import { WebModule } from "../../types/web-module"
 */
import LatexDiffRouter from './app/src/LatexDiffRouter.mjs'

/** @type {WebModule} */
const LatexDiffModule = {
  router: LatexDiffRouter,
}

export default LatexDiffModule
