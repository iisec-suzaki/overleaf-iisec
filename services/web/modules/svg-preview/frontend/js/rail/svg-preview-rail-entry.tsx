/**
 * 左レールの「SVG Preview」タブ定義です（issue #21 Phase 1）。
 * railEntries（settings.defaults.js）から登録され、ファイルツリーや
 * AI Assistant と同じ並びにタブとして表示されます。
 */
import type { RailElement } from '@/features/ide-react/util/rail-types'
import SvgPreviewPanel from './SvgPreviewPanel'

const svgPreviewRailEntry = {
  key: 'svg-preview',
  icon: 'image',
  title: 'SVG プレビュー',
  component: <SvgPreviewPanel />,
} as unknown as RailElement

export default svgPreviewRailEntry
