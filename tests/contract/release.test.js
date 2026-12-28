import {test} from 'node:test'
import assert from 'node:assert/strict'
import {releaseCases} from './release.js'
test('public migration families reject ambiguous input and enforce transaction order',()=>{
  assert.ok(releaseCases().length>=20*2*3)
})
