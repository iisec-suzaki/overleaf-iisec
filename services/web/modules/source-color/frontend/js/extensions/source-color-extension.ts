/**
 * CodeMirror extension for the Source Color module (issue #33).
 *
 * Decorates syntax tokens inside existing verbatim / listings environments.
 * The LaTeX source is not rewritten: custom rendering applies the colour spans
 * directly to the editor content (source and visual views).
 */
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
} from '@codemirror/view'
import { Annotation, type Extension } from '@codemirror/state'
import {
  applyPaletteVariables,
  collectHighlightSpans,
  readSourceColorSettings,
} from '../util/source-color'

const sourceColorSettingsChanged = Annotation.define<boolean>()

const TOKEN_CLASS: Record<string, string> = {
  keyword: 'ol-cm-source-color-keyword',
  type: 'ol-cm-source-color-type',
  function: 'ol-cm-source-color-function',
  literal: 'ol-cm-source-color-literal',
  comment: 'ol-cm-source-color-comment',
}

const sourceColorTheme = EditorView.theme({
  '.ol-cm-source-color-keyword, .ol-cm-source-color-keyword *': {
    color: 'var(--ol-source-color-keyword) !important',
  },
  '.ol-cm-source-color-type, .ol-cm-source-color-type *': {
    color: 'var(--ol-source-color-type) !important',
  },
  '.ol-cm-source-color-function, .ol-cm-source-color-function *': {
    color: 'var(--ol-source-color-function) !important',
  },
  '.ol-cm-source-color-literal, .ol-cm-source-color-literal *': {
    color: 'var(--ol-source-color-literal) !important',
  },
  '.ol-cm-source-color-comment, .ol-cm-source-color-comment *': {
    color: 'var(--ol-source-color-comment) !important',
  },
})

function buildDecorations(text: string): DecorationSet {
  const settings = readSourceColorSettings()
  if (!settings.enabled) return DecorationSet.empty

  const ranges = collectHighlightSpans(text, settings).map(span =>
    Decoration.mark({ class: TOKEN_CLASS[span.kind] }).range(span.from, span.to)
  )
  return Decoration.set(ranges, true)
}

class SourceColorPlugin {
  decorations: DecorationSet
  view: EditorView
  listener: () => void

  constructor(view: EditorView) {
    this.view = view
    const settings = readSourceColorSettings()
    applyPaletteVariables(settings)
    this.decorations = buildDecorations(view.state.doc.toString())

    this.listener = () => {
      const updated = readSourceColorSettings()
      applyPaletteVariables(updated)
      this.decorations = buildDecorations(this.view.state.doc.toString())
      // Trigger CodeMirror's decoration refresh for palette/settings changes.
      this.view.dispatch({
        annotations: [sourceColorSettingsChanged.of(true)],
      })
    }
    window.addEventListener('editor:source-color-settings-change', this.listener)
  }

  destroy(): void {
    window.removeEventListener('editor:source-color-settings-change', this.listener)
  }

  update(view: EditorView, update: ViewUpdate): void {
    this.view = view
    if (
      update.docChanged ||
      update.viewportChanged ||
      update.transactions.some(tr =>
        tr.annotation(sourceColorSettingsChanged)
      )
    ) {
      this.decorations = buildDecorations(view.state.doc.toString())
    }
  }
}

export const extension = (_options: Record<string, any>): Extension[] => [
  sourceColorTheme,
  ViewPlugin.fromClass(SourceColorPlugin, {
    decorations: plugin => plugin.decorations,
  }),
]
