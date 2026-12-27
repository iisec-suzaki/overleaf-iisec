/**
 * 左レールの「Semantic Reader」タブ定義です（issue #39）。
 * railEntries（settings.defaults.js）から登録されます。
 */
import type { RailElement } from '@/features/ide-react/util/rail-types'
import SemanticReaderPanel from './SemanticReaderPanel'

const semanticReaderRailEntry = {
  key: 'semantic-reader',
  icon: 'visibility',
  title: 'Semantic Reader',
  component: <SemanticReaderPanel />,
} satisfies RailElement

export default semanticReaderRailEntry
