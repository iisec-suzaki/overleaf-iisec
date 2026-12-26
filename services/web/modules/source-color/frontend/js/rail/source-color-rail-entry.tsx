/**
 * 左レールの「ソースコード配色」タブ定義です（issue #33）。
 * railEntries（settings.defaults.js）から登録され、SVG Preview タブの
 * 直後に表示されます。
 */
import type { RailElement } from '@/features/ide-react/util/rail-types'
import SourceColorPanel from './SourceColorPanel'

const sourceColorRailEntry = {
  key: 'source-color',
  icon: 'brush',
  title: 'ソースコード配色',
  component: <SourceColorPanel />,
} as unknown as RailElement

export default sourceColorRailEntry
