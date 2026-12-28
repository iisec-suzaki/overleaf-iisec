// Exercise the production PDF text-layer code in Chromium, without a live LLM.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { stripTypeScriptTypes } = require('node:module')
const { chromium } = require('playwright')

async function run() {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.setContent(`
      <div class="textLayer">
        <span role="presentation">研究の</span>
        <span role="presentation">目的</span>
        <span role="presentation">結果</span>
      </div>`)
    const source = readFileSync(
      'services/web/modules/semantic-reader/frontend/js/rail/pdf-reader.ts', 'utf8'
    )
    const url = 'data:text/javascript;base64,' +
      Buffer.from(stripTypeScriptTypes(source)).toString('base64')
    const states = await page.evaluate(async url => {
      const { highlightPage } = await import(url)
      const layer = document.querySelector('.textLayer')
      const colors = () => [...layer.children].map(el => el.style.backgroundColor)
      const undo = highlightPage(layer, [{ label: 'goal', quote: '研究の 目的' }], () => 'yellow')
      const highlighted = colors()
      undo()
      return [highlighted, colors()]
    }, url)
    assert.deepEqual(states, [['yellow', 'yellow', ''], ['', '', '']])
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
