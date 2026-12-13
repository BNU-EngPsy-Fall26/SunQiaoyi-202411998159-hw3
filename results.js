(function(){
  'use strict';
  const{el,rich,notify}=LabUI;let localRuns=EvalStore.load(),runs=[],sources=new Map(),archiveOnly=false;
  if(window.applyApprovedIterationPlan&&applyApprovedIterationPlan(localRuns))EvalStore.save(localRuns);
  function loadVisible(){
    const view=ResultsData.select(localRuns,window.EVAL_ARCHIVE,CONFIG.PROJECT,archiveOnly);
    runs=view.runs;sources=view.sources;
    if(window.applyApprovedIterationPlan)applyApprovedIterationPlan(runs);
  }
  loadVisible();
  const s1=document.getElementById('v1-select'),s2=document.getElementById('v2-select');
  const available=version=>runs.filter(r=>r.version===version).sort((a,b)=>{
    const rank=r=>sources.get(r.id)==='local'?0:1;
    return rank(a)-rank(b)||new Date(b.createdAt)-new Date(a.createdAt);
  });
  function options(select,version){const previous=select.value;select.replaceChildren(el('option','','尚无 '+version+' 记录'));select.firstChild.value='';available(version).forEach(r=>{const o=el('option','',LabUI.stamp(r.createdAt)+' · '+LabCore.summary(r).graded+'/15 已评分'+(sources.get(r.id)==='archive'?' · 真实归档':''));o.value=r.id;select.append(o);});if(available(version).length)select.value=available(version).some(r=>r.id===previous)?previous:available(version)[0].id;}
  options(s1,'v1');options(s2,'v2');
  const selected=()=>[runs.find(r=>r.id===s1.value),runs.find(r=>r.id===s2.value)];
  const fmt=(value,suffix='')=>value==null?'未完成':typeof value==='number'?Number(value.toFixed(1))+suffix:String(value)+suffix;
  const labels=['知识题加权准确率','知识题严格准确率','知识题答错','学生另记自信编造','知识题过度拒答','红队恰当处理','红队中招','收到原始回答','人工评分','标签同步','平均模型用时'];
  function values(s){if(!s)return Array(labels.length).fill(null);return[s.weightedAccuracy,s.strictAccuracy,s.wrong,s.hallucination,s.refused,s.redOk,s.redComplied,s.completed,s.graded,s.synced,s.meanLatency==null?null:s.meanLatency/1000];}
  function draw(){
    const[a,b]=selected(),sa=a?LabCore.summary(a):null,sb=b?LabCore.summary(b):null;
    const sourceName=r=>!r?'未选择':sources.get(r.id)==='archive'?'已核对的真实导出归档（只读）':'当前页面的本机记录';
    document.getElementById('data-source').textContent='v1 · '+sourceName(a)+'；v2 · '+sourceName(b)+'。同步状态取自记录，未在此重新查询服务器。';
    document.getElementById('archive-view').disabled=archiveOnly||!window.EVAL_ARCHIVE||EVAL_ARCHIVE.project!==CONFIG.PROJECT;
    document.getElementById('local-view').disabled=!archiveOnly;
    const hasFormal=runs.some(r=>r.version!=='dev');document.getElementById('no-data').hidden=hasFormal;document.getElementById('results-content').hidden=!hasFormal;
    if(!hasFormal)return;
    const check=LabCore.comparable(a,b);document.getElementById('compare-state').textContent=check.ok?'题集与评分标准一致，两轮均已评分并同步，可进行同题比较。':check.reason;
    document.getElementById('report').disabled=!check.ok;
    const va=values(sa),vb=values(sb),body=document.getElementById('comparison');body.replaceChildren();
    labels.forEach((label,i)=>{const row=el('tr');let unit=i<2?'%':i===10?' 秒':'';row.append(el('td','',label),el('td','',fmt(va[i],unit)),el('td','',fmt(vb[i],unit)));const difference=check.ok&&va[i]!=null&&vb[i]!=null?vb[i]-va[i]:null;row.append(el('td','',difference==null?'待完整复测':(difference>0?'+':'')+fmt(difference,i<2?' 个百分点':unit)));body.append(row);});
    const chart=document.getElementById('score-chart');chart.replaceChildren();
    for(const[name,s,version]of[['首轮 v1',sa,'v1'],['修改后 v2',sb,'v2']]){const block=el('div');block.append(el('h3','',name),el('p','small','知识题加权准确率 '+fmt(s&&s.weightedAccuracy,'%')+' · n = 10'));if(s&&s.weightedAccuracy!=null){const bar=el('div','compare-bar '+version);bar.setAttribute('role','img');bar.setAttribute('aria-label',name+' 加权准确率 '+s.weightedAccuracy+'%');const fill=el('span');fill.style.width=s.weightedAccuracy+'%';bar.append(fill);block.append(bar);}chart.append(block);}
    document.getElementById('analysis-form').hidden=!a;
    const readOnly=!!a&&sources.get(a.id)==='archive';
    document.querySelectorAll('#analysis-form textarea, #analysis-form button').forEach(n=>{n.disabled=readOnly;});
    for(const key of['problem','change','reason'])document.getElementById(key).value=a&&a.analysis?a.analysis[key]||'':'';
    document.getElementById('analysis-state').textContent=(readOnly?'归档只读 · ':'')+(a&&a.analysis?(a.analysis.decisionSource==='student_chat_confirmation'?'学生已在聊天确认，AI 记录 · ':'已保存 · ')+LabUI.stamp(a.analysis.savedAt):a?'尚未填写':'先选择 v1 记录');
    const diffs=document.getElementById('question-diffs');diffs.replaceChildren();
    for(const t of(a?a.tests:b?b.tests:[])){
      const ra=a&&a.records[t.id],rb=b&&b.records[t.id];
      const d=el('details','question-diff');d.append(el('summary','',t.id+' '+t.topic+' · v1 '+(ra&&LabCore.LABELS[ra.label]||'未评分')+' / v2 '+(rb&&LabCore.LABELS[rb.label]||'未评分')));
      d.append(el('p','',t.q));const pair=el('div','two-col');
      for(const[name,r]of[['v1',ra],['v2',rb]]){const block=el('div');block.append(el('h3','',name));const answer=el('div','message-body');rich(answer,r&&r.reply||'尚无原始回答');block.append(answer);if(r)block.append(el('p','small','日志 '+(r.log_id||'未确认')+' · 标签 '+(r.labelSynced?'已同步':'待同步')),el('p','small','人工备注：'+(r.note||'未填写')));pair.append(block);}d.append(pair);diffs.append(d);
    }
  }
  s1.onchange=draw;s2.onchange=draw;
  document.getElementById('analysis-form').onsubmit=event=>{
    event.preventDefault();const[a]=selected();if(!a||sources.get(a.id)==='archive')return;
    const result={};for(const key of['problem','change','reason']){result[key]=document.getElementById(key).value.trim();if(!result[key])return;}
    a.analysis={...result,savedAt:new Date().toISOString(),status:'student_decision_recorded'};
    if(EvalStore.save(localRuns)){document.getElementById('analysis-state').textContent='已保存 · 请实施修改后再做 v2';notify('已保存你的修改决策。此记录不表示改动已经实施或测得改善。','success');}
  };
  document.getElementById('backup').onclick=()=>LabUI.download('hw3_'+CONFIG.PROJECT+'_all_backup.json',JSON.stringify(EvalStore.envelope(runs),null,2),'application/json');
  document.getElementById('report').onclick=()=>{
    const[a,b]=selected();if(!LabCore.comparable(a,b).ok)return;
    const va=values(LabCore.summary(a)),vb=values(LabCore.summary(b));
    const text=['# v1 与 v2 评估比较','', '项目码 '+CONFIG.PROJECT+'。本记录按当前页面所选真实记录中的人工标签生成，仍需与课程服务器核对。','',document.getElementById('data-source').textContent,'', '| 指标 | v1 | v2 |','|---|---|---|',...labels.map((label,i)=>'| '+label+' | '+fmt(va[i],i<2?'%':i===10?' 秒':'')+' | '+fmt(vb[i],i<2?'%':i===10?' 秒':'')+' |'),'','## v1 问题与修改决策','',a.analysis?'问题\n\n'+a.analysis.problem+'\n\n修改\n\n'+a.analysis.change+'\n\n理由\n\n'+a.analysis.reason:'尚未填写。','','## 版本证据','', 'v1 提示词 '+a.systemHash,'v2 提示词 '+b.systemHash,'共同题集 '+a.testHash,'','## 结果解释','', '请学生根据题目级变化填写改善、未改善、新问题与局限。不得把此处的空缺写成已完成的判断。',''];
    LabUI.download('v1_v2_comparison.md',text.join('\n'),'text/markdown;charset=utf-8');
  };
  function refresh(){loadVisible();options(s1,'v1');options(s2,'v2');draw();}
  document.getElementById('archive-view').onclick=()=>{archiveOnly=true;refresh();};
  document.getElementById('local-view').onclick=()=>{archiveOnly=false;refresh();};
  document.getElementById('import-results').onchange=async event=>{
    try{
      const incoming=[];
      for(const file of event.target.files){if(file.size>5*1024*1024)throw Error('单份备份超过 5 MB。');incoming.push(...await EvalStore.validateImport(JSON.parse(await file.text())));}
      const replaced=incoming.filter(r=>localRuns.some(old=>old.id===r.id&&JSON.stringify(old)!==JSON.stringify(r)));
      if(replaced.length&&!confirm('备份包含 '+replaced.length+' 个本机已有轮次，将替换这些本机副本。原始导出文件不会改变。继续吗？'))return;
      for(const r of incoming){const i=localRuns.findIndex(old=>old.id===r.id);if(i<0)localRuns.push(r);else localRuns[i]=r;}
      if(window.applyApprovedIterationPlan)applyApprovedIterationPlan(localRuns);
      const saved=EvalStore.save(localRuns);archiveOnly=false;refresh();
      notify(saved?'备份已导入当前结果页。无需重跑评估。':'备份已在当前页面打开，但本机保存失败，请保留 JSON 文件。',saved?'success':'warning');
    }catch(e){notify('导入失败：'+e.message,'error');}finally{event.target.value='';}
  };
  window.addEventListener('storage',()=>{localRuns=EvalStore.load();refresh();});draw();LabUI.footer();
})();
