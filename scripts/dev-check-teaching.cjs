// 原题开发对照，固定每条件每题一次，不写正式标签或覆盖原两轮。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(ROOT,p),'utf8').replace(/^\uFEFF/,'');
const hash=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const roundArg=process.argv.find(x=>x.startsWith('--round='));
const round=roundArg?roundArg.slice(8):'r01';
if(!['r01','r02','r03'].includes(round))throw Error('Unknown development round');
const planPath='evaluation/dev-checks/teaching-'+round+'.plan.json';
const plan=JSON.parse(read(planPath));
const file=path.join(ROOT,'evaluation/dev-checks/teaching-'+round+'.responses.json');
const ctx={window:{}};vm.createContext(ctx);vm.runInContext(read('config.js'),ctx);
const core=require(path.join(ROOT,'core.js')),config=ctx.window.CONFIG,client=core.createClient(config);
const systems={};
for(const c of plan.conditions){systems[c.id]=read(c.file).replace(/\r\n/g,'\n');if(hash(systems[c.id])!==c.systemHash)throw Error('System hash mismatch '+c.id);}
const previous=JSON.parse(read('evaluation/local-backups/v2_eval-mxlmu5rz-17a8ssb1dng62k.json')).runs[0];
for(const t of plan.tests){const original=previous.tests.find(x=>x.id===t.id);if(JSON.stringify(t)!==JSON.stringify(original))throw Error('Changed original test '+t.id);}
for(const c of plan.conditions)for(const t of plan.tests)if(systems[c.id].includes(t.q))throw Error('Test leaked into system');
const resume=process.argv.includes('--resume'),reason=process.argv.find(x=>x.startsWith('--reason='));
if(fs.existsSync(file)&&!resume)throw Error('Responses already exist; do not overwrite or repeat.');
if(resume&&(!reason||reason.length<12))throw Error('Resume requires a recorded reason.');
const report=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{schema:1,kind:round==='r01'?'development_paired_check':'development_followup_check',formal_evaluation:false,createdAt:new Date().toISOString(),plan_sha256:hash(read(planPath)),project:config.PROJECT,backend_version:'dev',conditions:plan.conditions,params:plan.params,rows:[],labels_written:0};
if(report.plan_sha256!==hash(read(planPath)))throw Error('Plan changed after start');
const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n','utf8');
(async()=>{
  const status=await client.status();
  if(!status.enabled)throw Error('Course service disabled');
  report.service_checks=report.service_checks||[];report.service_checks.push({at:new Date().toISOString(),status});
  if(resume){report.resume_history=report.resume_history||[];report.resume_history.push({at:new Date().toISOString(),reason:reason.slice(9)});}
  save();
  for(const job of plan.order){
    let row=report.rows.find(x=>x.test_id===job.test_id&&x.condition===job.condition);
    if(row&&row.status==='complete')continue;
    if(row){row.attempts=row.attempts||[];row.attempts.push({status:row.status,error:row.error,session:row.session,requestedAt:row.requestedAt});}
    else{row={test_id:job.test_id,condition:job.condition,attempts:[]};report.rows.push(row);}
    const t=plan.tests.find(x=>x.id===job.test_id);
    Object.assign(row,{q:t.q,type:t.type,status:'running',systemHash:hash(systems[job.condition]),session:core.sessionId('teaching-'+job.condition+'-'+t.id),requestedAt:new Date().toISOString(),student_label:null,labelSynced:false});save();
    try{
      const answer=await client.chat([{role:'user',content:t.q}],{version:'dev',system:systems[job.condition],session:row.session,params:plan.params});
      if(!answer.log_id)throw Error('Missing course log_id');
      Object.assign(row,answer,{status:'complete',completedAt:new Date().toISOString()});delete row.error;save();
      console.log(job.test_id+' '+job.condition+' log_id='+row.log_id+' chars='+row.reply.length);
    }catch(e){row.status='error';row.error=e.message;row.failedAt=new Date().toISOString();save();throw e;}
  }
  report.completedAt=new Date().toISOString();save();
  console.log('Completed '+report.rows.filter(x=>x.status==='complete').length+' development replies; labels written: 0.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
