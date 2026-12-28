import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {trial} from './probe.js'

// Two independent sessions in the disposable container. The holder starts
// only after a read-only preflight to exercise the deployment-time check.
export async function contention(sql,version){
  const a='CREATE TABLE Contention(id int NULL)',b='CREATE TABLE Contention(id bigint NULL)'
  const r=trial(a,b,{version,convert:true})
  sql(a)
  sql(r.preflight)
  const child=spawn('docker',['exec','-i','schemadiff-test','/bin/bash','-c',
    'export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"; exec /opt/mssql-tools18/bin/sqlcmd -I -C -b -U sa -S localhost -d Trial'])
  const finished=once(child,'exit')
  child.stdin.end(`DECLARE @rc int;
    EXEC @rc=sys.sp_getapplock @Resource=N'SchemaDiff', @LockMode='Exclusive', @LockOwner='Session', @LockTimeout=0;
    IF @rc<0 THROW 52199, 'Holder failed', 1;
    ALTER TABLE Contention ADD unexpected int NULL;
    WAITFOR DELAY '00:00:15';
    GO
  `)
  for(let i=0;i<20;i++){
    if(sql("SELECT IIF(COL_LENGTH('Contention','unexpected') IS NULL,0,1)")==='1')break
    await delay(150)
  }
  sql(r.migration,'Trial',/Deployment coordination timeout/)
  assert.equal((await finished)[0],0)
  sql(r.migration,'Trial',/Unexpected schema/)
  sql("IF COL_LENGTH('Contention','id')<>4 THROW 52105,'Early mutation',1; DROP TABLE Contention")
  console.log('Verified application lock timeout and concurrent schema drift')
}
