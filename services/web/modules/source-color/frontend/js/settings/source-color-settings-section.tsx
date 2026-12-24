import React from 'react'
import type { SettingsSection } from '@/features/ide-settings/context/types'
import SourceColorSettings from './source-color-settings'

/**
 * Settings modal editor-tab extra section hook for Source Color (issue #33).
 */
export default function sourceColorSettingsSection(): SettingsSection | null {
  return {
    key: 'source-color',
    title: 'ソースコード配色',
    settings: [
      {
        key: 'source-color-settings',
        component: <SourceColorSettings />,
      },
    ],
  }
}
