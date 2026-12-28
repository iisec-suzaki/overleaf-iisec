// latexdiff モジュールの純粋関数テストです（issue #22）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ARTIFACT_NAMES,
  isAllowedArtifact,
  isJobId,
  isPlausibleRef,
  isProjectId,
  isSafeProjectPath,
  isSafeTexPath,
  normalizeMarkupStyle,
  normalizeResultName,
  parseExtraArgs,
  parseHistoryId,
  parseHistoryRef,
} from '../src/LatexDiffUtil.mjs'

test('isProjectId only accepts 24-hex ObjectId', () => {
  assert.equal(isProjectId('64b000000000000000000000'), true)
  assert.equal(isProjectId('../etc/passwd'), false)
  assert.equal(isProjectId('64B000000000000000000000'), false) // 大文字は ObjectId ではない
  assert.equal(isProjectId(undefined), false)
})

test('isJobId only accepts 32-hex', () => {
  assert.equal(isJobId('a'.repeat(32)), true)
  assert.equal(isJobId('a/../b'.repeat(8)), false)
})

test('isPlausibleRef accepts tags/branches/shas and rejects shell/path tricks', () => {
  assert.equal(isPlausibleRef('v1.0'), true)
  assert.equal(isPlausibleRef('main'), true)
  assert.equal(isPlausibleRef('feature/x'), true)
  assert.equal(isPlausibleRef('HEAD'), true)
  assert.equal(isPlausibleRef('a1b2c3d'), true)
  assert.equal(isPlausibleRef('..'), false)
  assert.equal(isPlausibleRef('-x'), false)
  assert.equal(isPlausibleRef('main;rm -rf /'), false)
  assert.equal(isPlausibleRef('HEAD~5'), false) // 相対指定は rev-parse --verify に任せず差し戻す
  assert.equal(isPlausibleRef('refs/heads/main'), true)
  assert.equal(isPlausibleRef('a:b'), false)
})

test('isSafeTexPath requires relative .tex and blocks traversal', () => {
  assert.equal(isSafeTexPath('main.tex'), true)
  assert.equal(isSafeTexPath('sections/appendix.tex'), true)
  assert.equal(isSafeTexPath('../secret.tex'), false)
  assert.equal(isSafeTexPath('/etc/passwd'), false)
  assert.equal(isSafeTexPath('main.txt'), false)
  assert.equal(isSafeTexPath('-o.tex'), false)
})

test('isAllowedArtifact is a fixed whitelist', () => {
  assert.equal(isAllowedArtifact('diff.pdf'), true)
  assert.equal(isAllowedArtifact('diff.tex'), true)
  assert.equal(isAllowedArtifact('log.txt'), true)
  assert.equal(isAllowedArtifact('../meta.json'), false)
  assert.deepEqual(ARTIFACT_NAMES.length, 3)
})

test('isSafeProjectPath allows nested files and rejects traversal', () => {
  assert.equal(isSafeProjectPath('main.tex'), true)
  assert.equal(isSafeProjectPath('figures/plot.png'), true)
  assert.equal(isSafeProjectPath('.latexmkrc'), true)
  assert.equal(isSafeProjectPath('../secret'), false)
  assert.equal(isSafeProjectPath('a/../b'), false)
  assert.equal(isSafeProjectPath('/etc/passwd'), false)
  assert.equal(isSafeProjectPath('a\\b'), false)
  assert.equal(isSafeProjectPath('a//b'), false)
  assert.equal(isSafeProjectPath('a/./b'), false)
})

test('parseHistoryRef accepts latest and numeric versions only', () => {
  assert.deepEqual(parseHistoryRef('latest'), { kind: 'latest' })
  assert.deepEqual(parseHistoryRef('12'), { kind: 'version', version: 12 })
  assert.deepEqual(parseHistoryRef('v12'), { kind: 'version', version: 12 })
  assert.equal(parseHistoryRef('HEAD'), null)
  assert.equal(parseHistoryRef('-1'), null)
  assert.equal(parseHistoryRef('1.5'), null)
  assert.equal(parseHistoryId('v12'), 12)
  assert.equal(parseHistoryId('12'), null)
})

test('normalizeResultName keeps Japanese aliases and collapses controls', () => {
  assert.equal(
    normalizeResultName('  12/28面談から12/28夜までの差分\n'),
    '12/28面談から12/28夜までの差分'
  )
  assert.equal(normalizeResultName('a\n b\tc'), 'a b c')
  assert.equal(normalizeResultName(''), '')
  assert.equal(normalizeResultName('あ'.repeat(130)).length, 120)
  assert.equal(normalizeResultName(null), '')
})

test('normalizeMarkupStyle defaults and accepts only known styles', () => {
  assert.equal(normalizeMarkupStyle(undefined), 'UNDERLINE')
  assert.equal(normalizeMarkupStyle('cfont'), 'CFONT')
  assert.equal(normalizeMarkupStyle('BOLD'), 'BOLD')
  assert.equal(normalizeMarkupStyle('UNKNOWN'), null)
  assert.equal(normalizeMarkupStyle(123), null)
})

test('parseExtraArgs accepts safe latexdiff flags and rejects paths/injection', () => {
  assert.deepEqual(parseExtraArgs(''), [])
  assert.deepEqual(
    parseExtraArgs('--math-markup=off --no-del --type=CFONT'),
    ['--math-markup=off', '--no-del', '--type=CFONT']
  )
  assert.deepEqual(parseExtraArgs('--graphics-markup=new-only --no-label'), [
    '--graphics-markup=new-only',
    '--no-label',
  ])
  assert.equal(parseExtraArgs('--preamble=/etc/passwd'), null)
  assert.equal(parseExtraArgs('--math-markup=bad'), null)
  assert.equal(parseExtraArgs('--type=BAD'), null)
  assert.equal(parseExtraArgs('--no-del;rm -rf /'), null)
})
