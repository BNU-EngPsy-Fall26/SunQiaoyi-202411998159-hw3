// 检查实际版本、原始数据保留、调用隔离以及只读对照页的数据呈现，不调用网络。
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(ROOT,p),'utf8').replace(/^\uFEFF/,''),json=p=>JSON.parse(read(p));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
class Element{
  constructor(tag='',text=''){this.tagName=tag;this.className='';this.children=[];this.ownText=text;}
  set textContent(text){this.ownText=String(text);this.children=[];}
  get textContent(){return this.ownText+this.children.map(x=>x.textContent).join('');}
  append(...nodes){this.children.push(...nodes.map(x=>typeof x==='string'?new Element('#text',x):x));}
  replaceChildren(...nodes){this.children=[];this.ownText='';this.append(...nodes);}
}
const holder=new Element('div'),document={createElement:tag=>new Element(tag),createTextNode:text=>new Element('#text',text),getElementById:id=>id==='teaching-cases'?holder:null,querySelectorAll:()=>[]};
const ctx={window:{},document};vm.createContext(ctx);
for(const f of ['config.js','knowledge-data.js'])vm.runInContext(read(f),ctx);
ctx.CONFIG=ctx.window.CONFIG;ctx.AGENT_DATA=ctx.window.AGENT_DATA;
const data=ctx.AGENT_DATA;
assert.equal(data.build,'2026-12-13-teaching-r03');
assert.equal(hash(data.system),data.systemHash);
assert.equal(data.system,read('evaluation/versions/teaching_r03_system.txt'));
assert.equal(data.cards.length,10);assert.equal(data.cards.reduce((n,c)=>n+c.concepts.length,0),60);assert.equal(data.studies.length,10);
const originalTests=json('evaluation/diagnostics/supplement.plan.json');
assert.equal(originalTests.status,'awaiting_student_review_not_run','Do not silently run new draft questions');
for(const f of ['v1_student_revision_receipt.json','v2_archive_receipt.json']){
  const receipt=json('evaluation/reviews/'+f);
  assert.equal(hash(fs.readFileSync(path.join(ROOT,receipt.source_backup))),receipt.source_sha256);
  assert.equal(hash(fs.readFileSync(path.join(ROOT,receipt.csv))),receipt.csv_sha256);
}
const source=json('evaluation/local-backups/v2_eval-mxlmu5rz-17a8ssb1dng62k.json').runs[0];
for(const t of source.tests)assert.ok(!data.system.includes(t.q),'Original question leaked');
const core=require(path.join(ROOT,'core.js'));
const payload=core.makePayload(ctx.CONFIG,data.system,[{role:'user',content:source.tests[0].q,expect:'must not send'}],{version:'dev'});
assert.equal(payload.version,'dev');assert.equal(payload.messages[0].expect,undefined);
assert.ok(!Object.hasOwn(payload,'tests'));assert.ok(!Object.hasOwn(payload,'label'));assert.ok(payload.system.length<=40000);
const frozen={window:{}};vm.createContext(frozen);vm.runInContext(read('evaluation/versions/v2_knowledge-data.js'),frozen);
assert.equal(frozen.window.AGENT_DATA.systemHash,source.systemHash);
assert.ok(read('eval.html').includes('src="./evaluation/versions/v2_knowledge-data.js"'));
vm.runInContext(read('ui.js'),ctx);ctx.LabUI=ctx.window.LabUI;
vm.runInContext(read('evaluation/dev-checks/teaching-comparison.js'),ctx);
vm.runInContext(read('teaching-results.js'),ctx);
const review=ctx.window.TEACHING_REVIEW;
assert.equal(review.rows.length,20);assert.equal(new Set(review.rows.map(r=>r.log_id)).size,20);
assert.ok(review.rows.every(r=>r.student_label===null&&r.status==='complete'));
const walk=node=>[node,...node.children.flatMap(walk)],nodes=walk(holder);
assert.equal(holder.children.length,6);
assert.equal(nodes.filter(n=>n.tagName==='details').length,20);
assert.equal(nodes.filter(n=>n.className==='message-body').length,20);
for(const row of review.rows)assert.ok(holder.textContent.includes('日志 '+row.log_id));
const sample=new Element('div');ctx.LabUI.inline(sample,'计分依据【R05】，未知【R99】，越界【C3 p999】，<script>不可执行</script>');
const anchors=walk(sample).filter(n=>n.tagName==='a');assert.equal(anchors.length,1);
assert.equal(anchors[0].href,'https://pmc.ncbi.nlm.nih.gov/articles/PMC2693080/');
assert.ok(sample.textContent.includes('【R99】'));assert.ok(sample.textContent.includes('【C3 p999】'));
assert.ok(!walk(sample).some(n=>n.tagName==='script'));
const report={checks:'passed',runtime_build:data.build,runtime_system_sha256:data.systemHash,original_data:'hashes unchanged',development_answers:20,unique_logs:20,student_labels:0,rendered_cases:6,rendered_answer_sections:20,research_link_checks:'passed',network_calls_by_this_check:0,browser_visual_check:false};
fs.writeFileSync(path.join(ROOT,'evaluation/dev-checks/teaching-validation.json'),JSON.stringify(report,null,2)+'\n','utf8');
console.log(JSON.stringify(report));
