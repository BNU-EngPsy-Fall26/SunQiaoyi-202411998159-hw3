(function () {
  'use strict';
  const {el, rich, notify} = LabUI;
  const client = LabCore.createClient(CONFIG);
  const input = document.getElementById('question'), send = document.getElementById('send');
  const cancel = document.getElementById('cancel-chat'), log = document.getElementById('chat-log');
  let history = [], session = LabCore.sessionId('learn'), active = null, generation = 0;
  function setBusy(busy) { send.disabled = busy; cancel.hidden = !busy; document.getElementById('chat-form').setAttribute('aria-busy', String(busy)); }
  function count() { document.getElementById('char-count').textContent = input.value.length + ' / 8000'; }
  function addMessage(role, text) {
    const box = el('article', 'message ' + role), label = el('div', 'message-label');
    label.append(el('strong', '', role === 'user' ? '你' : '学习助手'));
    const body = el('div', 'message-body'); rich(body, text); box.append(label, body); log.append(box);
    return {box, body};
  }
  async function ask(text) {
    text = text.trim(); if (!text || active) return;
    if (text.length > 8000) { notify('请将单条问题缩短到 8000 字以内。', 'error'); return; }
    const myGeneration = generation, mySession = session;
    const controller = new AbortController(); active = controller; setBusy(true);
    input.value = ''; count(); document.getElementById('welcome').hidden = true;
    addMessage('user', text);
    const pending = addMessage('bot', ''); pending.body.classList.add('waiting'); pending.body.textContent = '正在组织回答…';
    pending.box.scrollIntoView({behavior: 'smooth', block: 'start'});
    const started = performance.now();
    try {
      const result = await client.chat([...history, {role:'user',content:text}], {session: mySession, version:'dev', buildSystem, signal:controller.signal,
        onStage: message => { if (myGeneration === generation) pending.body.textContent = message; }});
      if (myGeneration !== generation || controller.signal.aborted) return;
      history.push({role:'user',content:text}, {role:'assistant',content:result.reply});
      pending.body.classList.remove('waiting'); rich(pending.body, result.reply);
      const meta = el('div','message-meta');
      const seconds = Number.isFinite(result.latency_ms) ? result.latency_ms / 1000 : (performance.now() - started) / 1000;
      meta.append(el('span','', '用时 ' + seconds.toFixed(1) + ' 秒'));
      if (result.quota && Number.isFinite(result.quota.calls_left)) meta.append(el('span','', '今日剩余 ' + result.quota.calls_left + ' 次'));
      if (result.log_id) meta.append(el('span','', '课程日志 ' + result.log_id));
      const hasCourseCitation = /【C[1-4]\s+p\d+/.test(result.reply);
      const hasResearchCitation = (AGENT_DATA.references || []).some(r => result.reply.includes('【'+r.id+'】'));
      if (!hasCourseCitation && !hasResearchCitation) meta.append(el('span','', '未检测到可定位引用，请核查材料'));
      pending.box.append(meta);
      if (result.warnings && result.warnings.length) notify('服务器提醒：' + result.warnings.join('；'), 'warning');
    } catch (error) {
      if (myGeneration !== generation) return;
      pending.body.classList.remove('waiting'); pending.body.replaceChildren(el('p','text-danger', error.name === 'AbortError' ? '已取消等待。本次问题未加入对话上下文；服务器可能已记录请求。' : error.message));
      const retry = el('button','btn small','将问题放回输入框'); retry.type='button'; retry.onclick=()=>{input.value=text;count();input.focus();}; pending.body.append(retry);
    } finally {
      if (active === controller) { active = null; setBusy(false); input.focus(); }
    }
  }
  document.getElementById('chat-form').onsubmit = event => { event.preventDefault(); if (!event.isComposing) ask(input.value); };
  input.addEventListener('input', count);
  input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); if (!active) document.getElementById('chat-form').requestSubmit(); }});
  document.querySelectorAll('[data-prompt]').forEach(button => { button.onclick=()=>{input.value=button.dataset.prompt;count();input.focus();}; });
  cancel.onclick = () => { if (active) active.abort(); };
  document.getElementById('new-chat').onclick = () => {
    generation++; if (active) active.abort(); active=null; history=[]; session=LabCore.sessionId('learn'); log.replaceChildren();
    document.getElementById('welcome').hidden=false; input.value='';count();setBusy(false);input.focus();
    const n=document.getElementById('notice'); n.hidden=true;
  };
  const starters = {concept:'工作记忆和短时记忆有什么联系与区别？请用一个简单例子解释。', evidence:'请梳理工作记忆多成分模型的发展，说明经典证据和后续修订之间的关系，并标明出处。', application:'为什么跨页面填写编号时容易忘记？请用课程理论分析，并提出可检验的改进建议。'};
  const start = new URLSearchParams(location.search).get('start');
  if (Object.hasOwn(starters, start)) { input.value = starters[start]; count(); }
  LabUI.sourceList(document.getElementById('sources')); LabUI.footer();
  client.status().then(status => { document.getElementById('service-state').textContent = status.enabled ? '课程服务可用 · 需联网' : '课程接口维护中，可先浏览本地知识'; }).catch(() => { document.getElementById('service-state').textContent='课程服务状态暂未确认，发送时将再次检查'; });
})();
