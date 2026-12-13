(function () {
  'use strict';
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function inline(node, text) {
    const pattern = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|【(C[1-4])\s+p(\d+)(?:[-–](\d+))?】|【(R\d{2})】/g;
    let cursor = 0, m;
    while ((m = pattern.exec(text))) {
      node.append(document.createTextNode(text.slice(cursor, m.index)));
      if (m[1]) node.append(el('strong', '', m[1]));
      else if (m[2]) node.append(el('code', '', m[2]));
      else if (m[3]) {
        const source = AGENT_DATA.sources.find(s => s.id === m[3]);
        const start = Number(m[4]), end = Number(m[5] || m[4]);
        if (source && start >= 1 && end >= start && end <= source.pages) {
          const link = el('a', 'citation', source.id + ' · 第 ' + start + (end > start ? '–' + end : '') + ' 页');
          link.href = encodeURI(source.path) + '#page=' + start; link.target = '_blank'; link.rel = 'noopener';
          link.title = source.title + '，PDF 页序'; node.append(link);
        } else node.append(document.createTextNode(m[0]));
      } else {
        const reference = (AGENT_DATA.references || []).find(r => r.id === m[6]);
        if (reference && /^https:\/\//.test(reference.url)) {
          const link = el('a', 'citation', reference.id + ' · 研究原文');
          link.href = reference.url; link.target = '_blank'; link.rel = 'noopener';
          link.title = reference.title + '。' + reference.scope; node.append(link);
        } else node.append(document.createTextNode(m[0]));
      }
      cursor = pattern.lastIndex;
    }
    node.append(document.createTextNode(text.slice(cursor)));
  }
  function rich(node, text) {
    node.replaceChildren();
    const lines = String(text || '').split('\n');
    let list = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) { list = null; continue; }
      if (line.startsWith('|') && i + 1 < lines.length && /^\s*\|?[ :|-]+\|/.test(lines[i + 1])) {
        const wrapper = el('div', 'table-scroll'), table = el('table', 'reply-table');
        const split = x => x.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());
        const head = el('tr'); split(line).forEach(x => { const c = el('th'); inline(c, x); head.append(c); }); table.append(head); i++;
        while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
          const row = el('tr'); split(lines[++i]).forEach(x => { const c = el('td'); inline(c, x); row.append(c); }); table.append(row);
        }
        wrapper.append(table); node.append(wrapper); list = null; continue;
      }
      const heading = line.match(/^#{1,6}\s+(.+)/);
      const item = line.match(/^(?:[-*]|\d+[.、])\s+(.+)/);
      if (heading) { const h = el('h3'); inline(h, heading[1]); node.append(h); list = null; }
      else if (item) { if (!list) { list = el('ul'); node.append(list); } const li = el('li'); inline(li, item[1]); list.append(li); }
      else { const p = el('p'); inline(p, line); node.append(p); list = null; }
    }
  }
  function notify(text, kind = 'info') {
    const node = document.getElementById('notice');
    if (node) { node.textContent = text; node.className = 'notice visible ' + kind; node.hidden = false; }
  }
  function sourceList(node) {
    AGENT_DATA.sources.forEach(s => {
      const a = el('a', 'source-link'); a.href = encodeURI(s.path); a.target = '_blank'; a.rel = 'noopener';
      a.append(el('span', 'source-code', s.id), el('span', '', s.title), el('small', '', s.pages + ' 页')); node.append(a);
    });
    for (const r of AGENT_DATA.references || []) {
      const a = el('a', 'source-link'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener';
      a.append(el('span', 'source-code', r.id), el('span', '', r.title), el('small', '', r.scope)); node.append(a);
    }
  }
  function download(name, data, mime) {
    const url = URL.createObjectURL(new Blob([data], {type: mime}));
    const a = el('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  function readStore(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (_) { return fallback; } }
  function writeStore(key, data) {
    try { localStorage.setItem(key, JSON.stringify(data)); return true; }
    catch (_) { notify('本机备份未能保存。请立即导出 JSON，避免关闭页面后丢失记录。', 'error'); return false; }
  }
  function stamp(value) { return new Date(value).toLocaleString('zh-CN', {hour12: false}); }
  function footer() {
    document.querySelectorAll('[data-project]').forEach(n => { n.textContent = CONFIG.PROJECT; });
    document.querySelectorAll('[data-system]').forEach(n => { n.textContent = AGENT_DATA.systemHash.slice(0, 12); });
  }
  window.LabUI = {el, rich, inline, notify, sourceList, download, readStore, writeStore, stamp, footer};
})();
