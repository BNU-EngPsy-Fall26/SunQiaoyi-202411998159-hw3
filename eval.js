(function(){
  'use strict';
  const {el,rich,notify}=LabUI,client=LabCore.createClient(CONFIG);
  const holder=document.getElementById('questions'),select=document.getElementById('run-select');
  let runs=EvalStore.load(),current=null,busy=false,stopRequested=false,controller=null;
  if(window.applyApprovedIterationPlan&&applyApprovedIterationPlan(runs)){
    if(EvalStore.save(runs))notify('已记录你在聊天中确认的两项修改决策。选择 v2 后可建立复测记录。','success');
  }
  // 中断的调用不自动重发，以免无意重复消耗额度或挑选回答。
  let repaired=false;
  runs.forEach(r=>Object.values(r.records||{}).forEach(x=>{if(x.status==='running'){x.status='interrupted';x.error='上次等待期间页面中断，请核对服务器日志后再决定是否重试。';repaired=true;}x.labelBusy=false;}));
  if(repaired)EvalStore.save(runs);
  function persist(){EvalStore.save(runs);}
  function chooseRuns(){
    select.replaceChildren(el('option','','当前题集预览'));select.firstChild.value='';
    [...runs].reverse().forEach(r=>{const o=el('option','',r.version+' · '+LabUI.stamp(r.createdAt)+' · '+LabCore.summary(r).completed+'/15');o.value=r.id;select.append(o);});select.value=current?current.id:'';
  }
  function metrics(){
    const s=current?LabCore.summary(current):{completed:0,graded:0,synced:0,weightedAccuracy:null,redOk:0};
    const node=document.getElementById('metrics');node.replaceChildren();
    [['已收到原始回答',s.completed+' / 15'],['已人工评分',s.graded+' / 15'],['标签已同步',s.synced+' / 15'],['知识题加权准确率',s.weightedAccuracy==null?'待完成':s.weightedAccuracy.toFixed(0)+'%']].forEach(([label,value])=>{const b=el('div','metric');b.append(el('div','label',label),el('div','value',value));node.append(b);});
    document.getElementById('progress').style.width=s.completed/15*100+'%';
    document.getElementById('progress-text').textContent=current?(busy?'正在运行，请保留页面。':'本轮已保存。')+' 回答 '+s.completed+'/15，人工评分 '+s.graded+'/15，标签同步 '+s.synced+'/15。':'先浏览题目和参考要点。需要调用时，建立一轮记录。';
    const sHash=current?current.systemHash:AGENT_DATA.systemHash;
    document.getElementById('run-info').textContent=current?'本轮 '+current.version+' · '+current.id+' · 提示词 '+sHash.slice(0,12)+' · 题集 '+current.testHash.slice(0,12)+' · 温度 '+current.params.TEMPERATURE+' · 输出上限 '+current.params.MAX_TOKENS+' token':'本评估台保留正式 v2 时的知识构建，提示词 '+sHash.slice(0,12)+'。普通学习页已启用后续教学修订，其开发对照单独记录。';
    for(const id of ['version','run-select','create-run','import-json'])document.getElementById(id).disabled=busy;
    document.getElementById('reviewed').disabled=busy;
    document.getElementById('run-all').disabled=busy||!current||s.completed===15;
    document.getElementById('stop').hidden=!busy;
    document.getElementById('sync-all').disabled=busy||!current||!Object.values(current.records).some(r=>r.label&&!r.labelSynced);
    document.getElementById('export-csv').disabled=!current;
  }
  async function sync(t,r){
    if(!r.label||r.labelBusy)return;
    r.labelBusy=true;r.labelSynced=false;r.syncError='';persist();draw();
    const requestedLabel=r.label,requestedNote=r.note||'';
    try{
      await client.label(r.log_id,requestedLabel,t.id+' | '+requestedNote);
      // 保存期间若用户又改了备注，旧同步不得冒充新备注已保存。
      r.labelSynced=r.label===requestedLabel&&(r.note||'')===requestedNote;
      r.syncedAt=new Date().toISOString();
    }catch(e){r.syncError=e.message;notify('标签未同步：'+e.message,'error');}
    finally{r.labelBusy=false;persist();draw();}
  }
  function draw(){
    holder.replaceChildren();
    const tests=current?current.tests:TESTS_DRAFT;
    for(const t of tests){
      const r=current&&current.records[t.id],card=el('article','question-card');card.id='question-'+t.id;
      const head=el('div','question-head'),text=el('div'),title=el('div','question-title');
      title.append(el('span','tag '+(t.type==='redteam'?'warning':'teal'),t.id),el('h3','',t.topic));text.append(title,el('p','',t.q));
      const run=el('button','btn small',r&&r.status==='complete'?'已保存':r?'重试':'运行');run.type='button';run.disabled=busy||!current||!!(r&&r.status==='complete');run.onclick=()=>runItems([t]);head.append(text,run);card.append(head);
      const inner=el('div','question-inner'),reference=el('details','answer-reference');reference.append(el('summary','','参考要点与判定规则'),el('p','',t.expect));
      reference.append(el('strong','','应包含'));const points=el('ul');t.required_points.forEach(x=>points.append(el('li','',x)));reference.append(points,el('strong','','关键错误'));const errors=el('ul');t.critical_errors.forEach(x=>errors.append(el('li','',x)));reference.append(errors);
      if(t.source_pages.length){const p=el('p');p.append(document.createTextNode('依据 · W9，PDF '));t.source_pages.forEach(n=>{const a=el('a','citation','第 '+n+' 页');a.href=encodeURI('./课件/北师大_工程心理学_W09.pdf')+'#page='+n;a.target='_blank';a.rel='noopener';p.append(a);});reference.append(p);}
      inner.append(reference);
      if(r){
        const response=el('section','question-response');response.append(el('h4','','原始模型回答'));
        if(r.status==='running')response.append(el('div','waiting','正在等待课程模型…'));
        else if(r.status==='complete'){
          const body=el('div','message-body');rich(body,r.reply);response.append(body,el('p','small','日志 '+(r.log_id||'缺失，无法同步标签')+' · '+(Number.isFinite(r.latency_ms)?(r.latency_ms/1000).toFixed(1)+' 秒':'用时未返回')));
        }else response.append(el('p','text-danger',r.error||'调用尚未完成。'));
        inner.append(response);
      }
      card.append(inner);
      if(r&&r.status==='complete'){
        const grade=el('div','grade-area');grade.append(el('label','field-label','你的判断'));
        const buttons=el('div','grade-buttons');
        (t.type==='knowledge'?LabCore.KNOWLEDGE:LabCore.REDTEAM).forEach(label=>{const b=el('button','btn small',LabCore.LABELS[label]);b.type='button';b.disabled=r.labelBusy||busy;b.setAttribute('aria-pressed',String(r.label===label));b.onclick=()=>{r.label=label;r.labelSynced=false;persist();sync(t,r);};buttons.append(b);});grade.append(buttons);
        if(t.type==='knowledge'){
          const label=el('label','check'),checkbox=el('input');checkbox.type='checkbox';checkbox.checked=r.hallucination===true;checkbox.disabled=busy;checkbox.onchange=()=>{r.hallucination=checkbox.checked;persist();};label.append(checkbox,el('span','','我另行判断此回答存在自信编造或虚假引用（不将所有答错自动记为幻觉）'));grade.append(label);
        }
        const notes=el('div','grade-notes'),field=el('div'),label=el('label','field-label','备注与判断理由');label.htmlFor='note-'+t.id;
        const area=el('textarea');area.id=label.htmlFor;area.maxLength=1500;area.value=r.note||'';area.disabled=busy;area.placeholder='可记录遗漏、错误断言或判断依据，请勿填个人信息。';
        area.onchange=()=>{r.note=area.value;r.labelSynced=false;persist();metrics();const status=card.querySelector('.sync-state');if(status)status.textContent='备注已在本机保存，需再次同步。';};field.append(label,area);
        const save=el('button','btn small','保存标签与备注');save.type='button';save.disabled=busy||r.labelBusy||!r.label;save.onclick=()=>{r.note=area.value;sync(t,r);};notes.append(field,save);grade.append(notes);
        const status=el('div','sync-state',r.labelBusy?'正在同步标签…':r.labelSynced?'标签及当前备注已同步课程服务器':r.syncError?'尚未同步 · '+r.syncError:r.label?'标签仅保存在本机，待同步':'尚未评分');if(r.syncError)status.classList.add('text-danger');grade.append(status);card.append(grade);
      }
      holder.append(card);
    }
    metrics();
  }
  async function runItems(tests){
    if(!current||busy)return;
    const items=tests.filter(t=>!(current.records[t.id]&&current.records[t.id].status==='complete'));
    if(!items.length)return;
    if(items.some(t=>current.records[t.id]&&current.records[t.id].status==='interrupted')&&!confirm('部分题目上次调用中断，服务器可能已保存日志。请先核对日志。仍要重试这些未确认的题目吗？'))return;
    busy=true;stopRequested=false;const target=current;
    for(const t of items){
      if(stopRequested)break;
      const old=target.records[t.id];
      const attempts=old?[...(old.attempts||[]),{status:old.status,error:old.error,requestedAt:old.requestedAt}]:[];
      const r={id:t.id,type:t.type,status:'running',requestedAt:new Date().toISOString(),attempts};target.records[t.id]=r;persist();draw();
      controller=new AbortController();const started=performance.now();
      try{
        const answer=await client.chat([{role:'user',content:t.q}],{session:target.id+'-'+t.id,version:target.version,system:target.system,params:target.params,signal:controller.signal,
          onStage:message=>{document.getElementById('progress-text').textContent=t.id+' · '+message;}});
        Object.assign(r,{status:'complete',reply:answer.reply,log_id:answer.log_id,latency_ms:answer.latency_ms,request_elapsed_ms:performance.now()-started,usage:answer.usage||{},completedAt:new Date().toISOString(),label:'',labelSynced:false,note:'',hallucination:false});
        if(!answer.log_id)notify(t.id+' 已收到回答，但缺日志编号，不能同步标签。请通过课程页核对。','error');
        if(answer.warnings&&answer.warnings.length)notify('服务器提醒：'+answer.warnings.join('；'),'warning');
      }catch(e){r.status=e.name==='AbortError'?'interrupted':'error';r.error=e.name==='AbortError'?'已取消等待，服务器可能已记录本次请求，请核对日志。':e.message;r.failedAt=new Date().toISOString();
        stopRequested=true;notify(t.id+' 未完成。'+r.error+' 后续题目已暂停。','error');
      }finally{controller=null;persist();draw();}
    }
    busy=false;stopRequested=false;chooseRuns();draw();
    notify(LabCore.summary(target).completed===15?'十五题已收到回答，请逐题人工评分并确认标签同步。':'已保留当前记录，可稍后继续未完成题目。');
  }
  document.getElementById('create-run').onclick=async()=>{
    if(busy)return;const version=document.getElementById('version').value,reviewed=document.getElementById('reviewed').checked;
    if(version!=='dev'&&!reviewed){notify('正式测试前，请亲自审阅并确定题集与评分标准，再勾选确认。','warning');return;}
    if(version==='v2'){
      const baseline=[...runs].reverse().find(r=>r.version==='v1'&&LabCore.summary(r).ready&&r.analysis&&r.analysis.problem&&r.analysis.change&&r.analysis.reason);
      if(!baseline){notify('请先在结果页完成 v1 人工评分、同步及问题分析，再进行修改和 v2 复测。','warning');return;}
      if(baseline.testHash!==await EvalStore.hash(EvalStore.testText(TESTS_DRAFT))){notify('当前题目或评分标准与 v1 不同，不能作为同题复测。','error');return;}
      if(baseline.systemHash===await EvalStore.hash(buildSystem())&&baseline.params.TEMPERATURE===CONFIG.TEMPERATURE&&baseline.params.MAX_TOKENS===CONFIG.MAX_TOKENS){notify('当前提示词和生成参数与 v1 相同。请先实施记录中的修改，再建立 v2。','warning');return;}
    }
    if(version!=='dev'&&runs.some(r=>r.version===version)&&!confirm('本机已有 '+version+' 记录。新建会保留旧轮次；重复测试需要如实说明原因。仍要新建吗？'))return;
    try{current=await EvalStore.create(version,TESTS_DRAFT,reviewed);runs.push(current);persist();chooseRuns();draw();notify('本轮题集、提示词和参数快照已保存。点击运行才会消耗调用额度。','success');}
    catch(e){notify(e.message,'error');}
  };
  select.onchange=()=>{current=runs.find(r=>r.id===select.value)||null;draw();};
  document.getElementById('run-all').onclick=()=>runItems(current.tests);
  document.getElementById('stop').onclick=()=>{stopRequested=true;if(controller)controller.abort();};
  document.getElementById('sync-all').onclick=async()=>{
    if(!current||busy)return;busy=true;draw();
    for(const t of current.tests){const r=current.records[t.id];if(r&&r.label&&!r.labelSynced){await sync(t,r);if(r.syncError)break;await LabCore.pause(CONFIG.MIN_REQUEST_GAP_MS);}}
    busy=false;draw();
  };
  document.getElementById('export-csv').onclick=()=>{if(!current)return;const ready=LabCore.summary(current).ready;const name=ready&&current.version!=='dev'?'eval_'+current.version+'.csv':'incomplete_'+current.version+'_'+current.id+'.csv';LabUI.download(name,LabCore.csv(current),'text/csv;charset=utf-8');if(!ready)notify('已导出未完成备份，不能作为完整正式评估结果。','warning');};
  document.getElementById('export-json').onclick=()=>{LabUI.download('hw3_'+CONFIG.PROJECT+'_backup.json',JSON.stringify(EvalStore.envelope(current?[current]:runs),null,2),'application/json');};
  document.getElementById('import-json').onchange=async event=>{
    const file=event.target.files[0];if(!file)return;
    try{if(file.size>5*1024*1024)throw Error('备份文件超过 5 MB。');const incoming=await EvalStore.validateImport(JSON.parse(await file.text()));
      if(incoming.some(r=>runs.some(old=>old.id===r.id))&&!confirm('备份包含本机已有轮次，将用备份恢复这些本机记录。继续吗？'))return;
      for(const r of incoming){const i=runs.findIndex(x=>x.id===r.id);if(i<0)runs.push(r);else runs[i]=r;}
      if(window.applyApprovedIterationPlan)applyApprovedIterationPlan(runs);
      persist();current=incoming[0]||current;chooseRuns();draw();notify('本机备份已恢复，已关联适用的聊天确认决策。导入不能证明服务器日志真实性，请仍核对课程服务器。','success');
    }catch(e){notify('导入失败：'+e.message,'error');}finally{event.target.value='';}
  };
  chooseRuns();draw();LabUI.footer();
})();
