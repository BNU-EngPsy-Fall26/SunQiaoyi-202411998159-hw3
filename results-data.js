(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.ResultsData=api;
})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  function select(localRuns,archive,project,archiveOnly=false){
    const local=Array.isArray(localRuns)?localRuns.filter(r=>r&&r.project===project):[];
    const archived=archive&&archive.project===project&&Array.isArray(archive.runs)?JSON.parse(JSON.stringify(archive.runs)):[];
    const sources=new Map(),runs=[];
    if(!archiveOnly)for(const r of local){runs.push(r);sources.set(r.id,'local');}
    for(const r of archived){if(!sources.has(r.id)){runs.push(r);sources.set(r.id,'archive');}}
    return{runs,sources};
  }
  return{select};
});
