(() => {
  'use strict';
  const RECORDS_KEY = 'engpsy_hw3_usability_records_20261213_v1';
  const DRAFT_KEY = 'engpsy_hw3_usability_draft_20261213_v1';
  const form = document.getElementById('survey-form');
  const $ = id => document.getElementById(id);
  const susItems = [
    '我愿意经常使用这个系统。', '我觉得这个系统不必要地复杂。',
    '我觉得这个系统容易使用。', '我觉得需要技术人员的帮助才能使用这个系统。',
    '我觉得系统中的各项功能整合良好。', '我觉得这个系统有太多不一致的地方。',
    '我认为大多数人能很快学会使用这个系统。', '我觉得这个系统用起来很繁琐。',
    '使用这个系统时，我感到很有信心。', '开始使用这个系统前，我需要学习很多东西。'
  ];
  const agreement = ['非常不同意', '不同意', '中立', '同意', '非常同意'];
  const trustLabels = ['完全不信任', '比较不信任', '一般', '比较信任', '非常信任'];
  const results = ['独立完成', '帮助后完成', '未完成'];
  let records = [], step = 0, startedAt = '', storageOK = true, saving = false;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function storageError() {
    storageOK = false;
    $('storage-warning').hidden = false;
    $('storage-warning').textContent = '浏览器本地保存不可用或已有数据无法读取。本次内容仍保留在当前页面内存中，请完成后立即下载 JSON 备份，不要关闭或刷新。原有存储不会被覆盖。';
  }
  try {
    const stored = localStorage.getItem(RECORDS_KEY);
    if (stored !== null) {
      records = JSON.parse(stored);
      if (!Array.isArray(records) || records.some(r => !/^P\d{2}$/.test(r.participant_id) || !Array.isArray(r.sus_answers) || r.sus_answers.length !== 10 || r.sus_answers.some(n => !Number.isInteger(n) || n < 1 || n > 5) || !Array.isArray(r.tasks) || r.tasks.length !== 3)) throw new Error('Invalid stored records');
    }
    localStorage.setItem(DRAFT_KEY + '_probe', '1'); localStorage.removeItem(DRAFT_KEY + '_probe');
  } catch { records = []; storageError(); }
  function scale(name, labels) {
    return labels.map((label, i) => `<label><input type="radio" name="${name}" value="${i+1}" required><strong>${i+1}</strong><span>${label}</span></label>`).join('');
  }
  $('sus-items').innerHTML = susItems.map((text, i) => `<fieldset class="rating"><legend>S${i+1} · ${text}</legend><div class="scale">${scale('s'+(i+1), agreement)}</div></fieldset>`).join('');
  $('trust-options').innerHTML = scale('trust', trustLabels);
  for (let i = 1; i <= 3; i++) {
    $('task-fields-'+i).innerHTML = `<div class="task-result-grid"><div><label for="task${i}_result">实际完成情况</label><select id="task${i}_result" name="task${i}_result" required><option value="">请选择</option>${results.map(s=>`<option>${s}</option>`).join('')}</select></div><div><label for="task${i}_source">记录依据</label><select id="task${i}_source" name="task${i}_source" required><option value="">请选择</option><option>作者现场观察</option><option>参与者自报</option></select></div><div><label for="task${i}_seconds">用时秒（选填）</label><input id="task${i}_seconds" name="task${i}_seconds" type="number" min="0" max="86400" step="1" placeholder="未计时留空"></div></div><label for="task${i}_notes">困难与得到的帮助（选填）</label><textarea id="task${i}_notes" name="task${i}_notes" maxlength="1600" placeholder="例如卡在哪一步、是否得到提示、是否发生服务错误"></textarea>`;
  }
  const panels = [...document.querySelectorAll('[data-panel]')];
  function notify(text, error = false) {
    $('feedback').textContent = text; $('feedback').className = 'notice' + (error ? ' error' : ' success'); $('feedback').hidden = false;
  }
  function setStep(next, scroll = true) {
    step = next;
    panels.forEach((panel, i) => { panel.hidden = i !== step; });
    document.querySelectorAll('[data-step]').forEach((el, i) => { if (i === step) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current'); });
    $('back').hidden = step === 0; $('next').hidden = step === 2; $('save').hidden = step !== 2;
    $('next').textContent = step === 0 ? '开始三个任务' : '填写使用感受';
    if (scroll) document.querySelector('.survey-steps').scrollIntoView({behavior:'smooth',block:'start'});
  }
  function validPanel(panel) {
    for (const field of panel.querySelectorAll('input,textarea,select')) {
      if (!field.checkValidity()) { field.reportValidity(); return false; }
    }
    return true;
  }
  function getFields() {
    const data = Object.fromEntries(new FormData(form));
    for (const key of Object.keys(data)) if (typeof data[key] === 'string') data[key] = data[key].trim();
    return data;
  }
  function persistDraft() {
    if (!startedAt) startedAt = new Date().toISOString();
    if (storageOK) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({step, started_at:startedAt, fields:getFields()})); $('draft-status').textContent = '填写进度已暂存本机'; }
      catch { storageError(); }
    }
  }
  function nextId() { return Array.from({length:10}, (_,i)=>'P'+String(i+1).padStart(2,'0')).find(id=>!records.some(r=>r.participant_id===id)) || ''; }
  function resetForNext() {
    form.reset(); startedAt = ''; $('participant_id').value = nextId();
    $('entry').hidden = false; $('saved').hidden = true; $('feedback').hidden = true;
    $('organizer').open = false; $('draft-status').textContent = ''; setStep(0, false);
    if (storageOK) { try { localStorage.removeItem(DRAFT_KEY); } catch { storageError(); } }
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function susScore(answers) { return answers.reduce((sum,n,i)=>sum+(i%2 === 0 ? n-1 : 5-n),0)*2.5; }
  function renderSummary() {
    const node = $('record-summary'); node.replaceChildren();
    const intro = document.createElement('p'); intro.textContent = `已保存 ${records.length} 份匿名问卷。`; node.append(intro);
    if (!records.length) return;
    const mean = nums => (nums.reduce((a,b)=>a+b,0)/nums.length).toFixed(1);
    const stats = document.createElement('p'); stats.textContent = `SUS 平均 ${mean(records.map(r=>susScore(r.sus_answers)))} / 100；整体信任平均 ${mean(records.map(r=>r.trust))} / 5。`; node.append(stats);
    const div = document.createElement('div'); div.className = 'record-scroll';
    div.innerHTML = `<table><thead><tr><th>编号</th><th>三个任务</th><th>SUS</th><th>信任</th></tr></thead><tbody>${records.map(r=>`<tr><td>${escape(r.participant_id)}</td><td>${r.tasks.map(t=>escape(t.result)).join(' / ')}</td><td>${susScore(r.sus_answers)}</td><td>${escape(r.trust)}</td></tr>`).join('')}</tbody></table>`; node.append(div);
  }
  function download(content, extension, type) {
    const blob = new Blob([content], {type}); const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url;
    anchor.download = 'hw3_usability_'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+extension;
    document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportJSON() {
    if (!records.length) { notify('还没有已保存的问卷。请先完成并保存一份。', true); return; }
    download(JSON.stringify({schema_version:1, exported_at:new Date().toISOString(), study_build:'teaching-r03', questionnaire:'SUS_Brooke1996_Chinese_working_translation_v1', trust_scale:'custom_single_item_1_to_5', sus_items:susItems, agreement_labels:agreement, trust_labels:trustLabels, task3_prompt:$('task3-prompt').textContent, records},null,2), 'json','application/json;charset=utf-8');
  }
  function csvCell(value) {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = "'" + text;
    return '"'+text.replace(/"/g,'""')+'"';
  }
  function exportCSV() {
    if (!records.length) { notify('还没有已保存的问卷。', true); return; }
    const header = ['participant_id','study_build','background','device','started_at','saved_at','consent', ...[1,2,3].flatMap(i=>['result','source','seconds','notes','answer'].map(k=>'task'+i+'_'+k)), 'log_id', ...susItems.map((_,i)=>'S'+(i+1)), 'sus_score','trust_1_to_5','difficulty','improvement'];
    const rows = records.map(r=>[r.participant_id,r.study_build,r.background,r.device,r.started_at,r.saved_at,r.consent,...r.tasks.flatMap(t=>[t.result,t.source,t.seconds,t.notes,t.answer]),r.log_id,...r.sus_answers,susScore(r.sus_answers),r.trust,r.difficulty,r.improvement]);
    download('\uFEFF'+[header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n'), 'csv','text/csv;charset=utf-8');
  }
  form.addEventListener('input',persistDraft); form.addEventListener('change',persistDraft);
  $('next').addEventListener('click',()=>{
    if (!validPanel(panels[step])) return;
    if (records.some(r=>r.participant_id === $('participant_id').value)) { notify('这个编号已有保存记录，请换下一位的匿名编号。旧记录不会被覆盖。', true); return; }
    $('feedback').hidden = true; setStep(step+1); persistDraft();
  });
  $('back').addEventListener('click',()=>{setStep(Math.max(0,step-1));persistDraft();});
  form.noValidate = true;
  form.addEventListener('submit',event=>{
    event.preventDefault(); if (saving) return;
    for (let i=0;i<panels.length;i++) { setStep(i,false); if(!validPanel(panels[i])) return; }
    const data = getFields();
    const textFields = [...form.querySelectorAll('textarea[required]')];
    const blank = textFields.find(field=>!field.value.trim());
    if (blank) { setStep(Number(blank.closest('[data-panel]').dataset.panel)); blank.focus(); notify('请填写实际体验，不能只输入空格。',true); return; }
    if (records.some(r=>r.participant_id===data.participant_id)) { setStep(0); notify('该编号已保存，不能覆盖旧问卷。请换下一位的编号。',true); return; }
    saving = true; $('save').disabled = true;
    const record = {participant_id:data.participant_id, study_build:'teaching-r03', background:data.background, device:data.device, consent:true, started_at:startedAt || new Date().toISOString(), saved_at:new Date().toISOString(),
      tasks:[1,2,3].map(i=>({id:'T'+i, result:data['task'+i+'_result'], source:data['task'+i+'_source'], seconds:data['task'+i+'_seconds']==='' ? null : Number(data['task'+i+'_seconds']), notes:data['task'+i+'_notes'], answer:data['task'+i+'_answer']})),
      log_id:data.log_id || null, sus_answers:susItems.map((_,i)=>Number(data['s'+(i+1)])), trust:Number(data.trust), difficulty:data.difficulty, improvement:data.improvement};
    records.push(record);
    if (storageOK) { try { localStorage.setItem(RECORDS_KEY,JSON.stringify(records)); localStorage.removeItem(DRAFT_KEY); } catch { storageError(); } }
    $('entry').hidden = true; $('saved').hidden = false; $('feedback').hidden = true;
    $('saved-copy').textContent = `${record.participant_id} 的问卷已${storageOK ? '保存到本机浏览器' : '保留在本页内存，请立即下载备份'}。当前共 ${records.length} 份。`;
    form.reset(); startedAt=''; renderSummary(); window.scrollTo({top:0,behavior:'smooth'});
    saving=false; $('save').disabled=false;
  });
  $('next-person').addEventListener('click',resetForNext);
  $('backup-now').addEventListener('click',exportJSON); $('export-json').addEventListener('click',exportJSON); $('export-csv').addEventListener('click',exportCSV);
  $('copy-prompt').addEventListener('click',async()=>{
    try { await navigator.clipboard.writeText($('task3-prompt').textContent); notify('问题已复制，请切换到学习对话粘贴。'); }
    catch { const range=document.createRange();range.selectNodeContents($('task3-prompt'));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);notify('请按 Ctrl+C 复制已选中的问题，再切换到学习对话。'); }
  });
  $('participant_id').value = nextId();
  if (storageOK) {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (draft && draft.fields && !records.some(r=>r.participant_id===draft.fields.participant_id)) {
        for (const [name,value] of Object.entries(draft.fields)) {
          const field = form.elements.namedItem(name); if (!field) continue;
          if (field instanceof RadioNodeList) field.value = value;
          else if (field.type==='checkbox') field.checked=Boolean(value);
          else field.value=value;
        }
        step = Number.isInteger(draft.step) ? Math.min(2,Math.max(0,draft.step)) : 0; startedAt=draft.started_at || '';
        $('draft-status').textContent = '已恢复未提交的填写进度';
      }
    } catch { notify('未能恢复草稿，请重新填写。已保存的问卷未受影响。',true); }
  }
  setStep(step,false); renderSummary();
})();
