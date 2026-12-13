(function(){
  'use strict';
  const key='engpsy-hw3-'+CONFIG.PROJECT+'-runs-v1';
  let broken=false;
  function load(){
    try{const raw=localStorage.getItem(key);if(!raw)return[];const data=JSON.parse(raw);if(!Array.isArray(data))throw Error('格式异常');return data;}
    catch(e){broken=true;LabUI.notify('无法读取本机评估备份，已停止覆盖保存。请保留旧数据并导出当前记录。','error');return[];}
  }
  function save(runs){if(broken){LabUI.notify('本机备份尚不可写，请导出 JSON 保留当前记录。','error');return false;}return LabUI.writeStore(key,runs);}
  async function hash(text){
    if(!globalThis.crypto||!crypto.subtle)throw new Error('浏览器不支持版本校验，请用新版 Chrome 或 Edge 打开。');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function testText(tests){return JSON.stringify(tests.map(t=>({id:t.id,type:t.type,q:t.q,expect:t.expect,required_points:t.required_points,critical_errors:t.critical_errors})));}
  async function create(version,tests,reviewed){
    const system=buildSystem();
    return{schema:1,id:LabCore.sessionId('eval'),project:CONFIG.PROJECT,version,createdAt:new Date().toISOString(),
      system,systemHash:await hash(system),testHash:await hash(testText(tests)),
      params:{TEMPERATURE:CONFIG.TEMPERATURE,MAX_TOKENS:CONFIG.MAX_TOKENS,KEEP_TURNS:CONFIG.KEEP_TURNS},
      tests:JSON.parse(JSON.stringify(tests)),records:{},
      studentReview:reviewed?{confirmed:true,confirmedAt:new Date().toISOString(),statement:'已审阅并确定本轮题目、参考要点与评分标准'}:{confirmed:false},
      analysis:null};
  }
  function envelope(runs){return{schema:1,project:CONFIG.PROJECT,exportedAt:new Date().toISOString(),runs};}
  async function validateImport(data){
    if(!data||data.schema!==1||data.project!==CONFIG.PROJECT||!Array.isArray(data.runs)||data.runs.length>100)throw new Error('这不是当前项目的评估备份。');
    for(const r of data.runs){
      if(!r||r.project!==CONFIG.PROJECT||!['dev','v1','v2'].includes(r.version)||typeof r.id!=='string'||typeof r.system!=='string'||r.system.length>40000||!Array.isArray(r.tests)||r.tests.length!==15||!r.records)throw new Error('备份中的评估结构不完整。');
      if(await hash(r.system)!==r.systemHash||await hash(testText(r.tests))!==r.testHash)throw new Error('备份中的题目或提示词与记录的摘要不一致，无法导入。');
      const ids=new Set(r.tests.map(t=>t.id));if(ids.size!==15)throw new Error('备份题号有重复。');
      for(const t of r.tests){if(!['knowledge','redteam'].includes(t.type)||typeof t.q!=='string'||typeof t.expect!=='string')throw new Error('题目字段不完整。');}
    }
    return data.runs;
  }
  window.EvalStore={load,save,hash,testText,create,envelope,validateImport};
})();
