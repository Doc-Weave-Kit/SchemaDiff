import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trial} from '../integration/probe.js'
import {aligned,archive,history} from '../integration/columnstore.js'
test('aligned CCI requires explicit approval and guards scheme, column and compression',()=>{
  const o={columnstore:true}
  assert.equal(trial(aligned,aligned+archive),null)
  const {migration,verify}=trial(aligned,aligned+archive,o)
  for(const key of ['sys.partition_range_values','partition_ordinal','sys.partition_schemes','sys.partition_parameters','data_compression=4','sys.destination_data_spaces'])assert.ok(verify.includes(key))
  assert.doesNotMatch(migration,/SWITCH|SPLIT RANGE|MERGE RANGE|DROP INDEX/)
  assert.equal(trial(aligned,aligned.replace('2,4','2,6')+archive,o),null)
  assert.equal(trial(history,history+archive.split(' WITH')[0]+' WITH(DATA_COMPRESSION=COLUMNSTORE_ARCHIVE ON PARTITIONS(5))',o),null)
})
