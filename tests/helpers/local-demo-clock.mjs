import {createLocalDemo as create} from '../../src/local-demo.mjs';
// Fixed local test date keeps old prescription fixtures in the visible window.
export function createLocalDemo(storage,options={}){
 return create(storage,{now:a=>new Date((a?.startDate||'2026-10-12')+'T18:00:00Z'),...options});
}
