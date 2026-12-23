// svg-preview モジュールの純粋関数テストです（issue #21 Phase 1）。
// Node 24 の型ストリッピングで直接 .ts を読みます（ビルド・ブラウザ不要）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPreviewSrcdoc,
  isSvgPath,
  stripExternalReferences,
} from '../../frontend/js/util/svg-preview.ts'

test('buildPreviewSrcdoc embeds CSP that allows no external loads', () => {
  const doc = buildPreviewSrcdoc('<svg></svg>')
  assert.match(doc, /Content-Security-Policy" content="default-src 'none'/)
  assert.ok(doc.includes('<svg></svg>'))
})

test('stripExternalReferences removes external hrefs, url() and script tags', () => {
  const evil = [
    '<svg xmlns="http://www.w3.org/2000/svg">',
    '<image href="https://evil.example/x.png"/>',
    '<use xlink:href="//evil.example/s.svg#a"/>',
    '<style>.a{background:url(http://evil.example/bg.png)}</style>',
    '<script>alert(1)</script>',
    '<g onload="alert(2)"/>',
    '</svg>',
  ].join('')
  const out = stripExternalReferences(evil)
  assert.doesNotMatch(out, /evil\.example/)
  assert.doesNotMatch(out, /<script/i)
  // 構造そのものは壊さない。
  assert.match(out, /<svg/)
})

test('isSvgPath matches only .svg case-insensitively', () => {
  assert.equal(isSvgPath('figures/Fig_1.SVG'), true)
  assert.equal(isSvgPath('a.svg.png'), false)
  assert.equal(isSvgPath(undefined), false)
})
