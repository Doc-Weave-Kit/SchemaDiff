import {compare} from '../index.js'
self.onmessage=({data})=>{
  try{ self.postMessage({result:compare(data.current,data.target,data.options)}) }
  catch(e){self.postMessage({error:e.message})}
}
