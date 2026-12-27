/**
 * Overleaf CE モジュール semantic-reader のエントリーポイントです（issue #39）。
 *
 * Semantic Reader 相当の読解支援機能（引用カード / オンデマンド定義 /
 * スキミングハイライト / 目次）を提供します。ルートは webRouter に登録し、
 * UI はレールタブ（railEntries）とソースエディタ拡張（sourceEditorExtensions）
 * から読み込みます。
 *
 * @import { WebModule } from "../../types/web-module"
 */
import SemanticReaderRouter from './app/src/SemanticReaderRouter.mjs'

/** @type {WebModule} */
const SemanticReaderModule = {
  router: SemanticReaderRouter,
}

export default SemanticReaderModule
