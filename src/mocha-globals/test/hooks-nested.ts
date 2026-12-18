import t from 'tap'
import {
  after,
  afterEach,
  before,
  beforeEach,
  describe,
  it,
  mount,
} from '../dist/esm/index.js'

mount(t)

const calls: string[] = []
beforeEach(() => calls.push('root beforeEach'))
afterEach(() => calls.push('root afterEach'))

describe('outer', () => {
  beforeEach(() => calls.push('outer beforeEach'))
  afterEach(() => calls.push('outer afterEach'))

  describe('inner', () => {
    before(() => calls.push('inner before'))
    after(() => calls.push('inner after'))
    beforeEach(async () => calls.push('inner beforeEach'))
    afterEach(async () => calls.push('inner afterEach'))

    it('a test', () => calls.push('test'))
  })
})

describe('an empty suite', () => {})

describe('check hook order', () => {
  t.same(calls, [
    'inner before',
    'root beforeEach',
    'outer beforeEach',
    'inner beforeEach',
    'test',
    'inner afterEach',
    'outer afterEach',
    'root afterEach',
    'inner after',
  ])
})
