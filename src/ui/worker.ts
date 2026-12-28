import {compare} from '../index.js'
import type {Options,Result} from '../index.js'

export interface Request {current:string; target:string; options:Options}
export type Response = {result:Result} | {error:string}

function reply(message:Response){self.postMessage(message)}
self.onmessage=({data}:MessageEvent<Request>)=>{
  try{reply({result:compare(data.current,data.target,data.options)})}
  catch(e){reply({error:e instanceof Error?e.message:String(e)})}
}
