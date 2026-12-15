import './fixtures/chalk.js'

import { Minimal } from '@tapjs/core'
import { Box } from 'ink'
import { render } from 'ink-testing-library'
import { stripVTControlCharacters } from 'node:util'
import React from 'react'
import t from 'tap'

const { TestSummary } = await t.mockImport<
  typeof import('../dist/esm/test-summary.js')
>('../dist/esm/test-summary.js', {
  '../dist/esm/ms.js': { ms: () => '{TIME}' },
})

t.test('long paths on narrow terminals', async t => {
  const tb = new Minimal({
    name: 'test/integration/very-long-directory-name/example.test.ts',
  })
  tb.pass('this is fine')
  tb.end()
  await tb.concat()
  const { lastFrame } = render(
    <Box width={42}>
      <TestSummary test={tb} />
    </Box>,
  )
  const frame = stripVTControlCharacters(lastFrame() ?? '')
  t.match(frame, /PASS .*1 OK \{TIME\}/)
  t.match(frame, /test\/.*….*\.test\.ts/)
})
