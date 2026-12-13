(function(){
  'use strict';
  const {el,rich}=LabUI;
  const requested=new URLSearchParams(location.search).get('week');
  let week=AGENT_DATA.cards.some(c=>c.id===requested)?requested:'all';
  const input=document.getElementById('search');
  function references(node,text){
    const pattern=/\b(C[1-4]) 第 ([\d、\s–—-]+) 页/g; let m;
    while((m=pattern.exec(text))){
      const source=AGENT_DATA.sources.find(s=>s.id===m[1]);
      const p=Number(m[2].match(/\d+/)[0]);
      if(source&&p>=1&&p<=source.pages){const a=el('a','citation',m[1]+' · PDF 第 '+m[2].trim()+' 页');a.href=encodeURI(source.path)+'#page='+p;a.target='_blank';a.rel='noopener';node.append(a);}
    }
  }
  function draw(){
    const q=input.value.trim().toLowerCase(),holder=document.getElementById('cards');holder.replaceChildren();let total=0;
    document.querySelectorAll('[data-week]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.week===week)));
    for(const card of AGENT_DATA.cards){
      if(week!=='all'&&week!==card.id)continue;
      const concepts=card.concepts.filter(c=>!q||(c.name+' '+c.text).toLowerCase().includes(q)||card.title.includes(q));
      if(!concepts.length)continue;total+=concepts.length;
      const section=el('details','week-section');section.open=!!q||week!=='all'||card.id==='W09';
      const summary=el('summary');summary.append(el('span','week-index',card.id),el('strong','',card.title),el('small','',concepts.length+' 个概念'));section.append(summary);
      const grid=el('div','concept-grid');
      for(const concept of concepts){const item=el('article','concept');item.append(el('h3','',concept.name),el('p','',concept.text));const links=el('div','concept-links');references(links,concept.text);item.append(links);grid.append(item);}
      section.append(grid,el('div','library-example','教学情境 · '+card.example));holder.append(section);
    }
    document.getElementById('match-count').textContent='显示 '+total+' / 60 个概念';document.getElementById('no-matches').hidden=total>0;
    const studies=document.getElementById('studies');studies.replaceChildren();let found=0;
    if(week==='all'||week==='W09')for(const study of AGENT_DATA.studies){if(q&&!(study.title+study.text).toLowerCase().includes(q))continue;found++;const d=el('details','study-item');d.append(el('summary','',study.title));const body=el('div','message-body');rich(body,study.text);d.append(body);studies.append(d);}
    document.getElementById('w9-studies').hidden=found===0;
  }
  for(const c of [{id:'all',title:'全部十周'},...AGENT_DATA.cards]){const b=el('button','week-filter',c.id==='all'?c.title:c.id);b.type='button';b.dataset.week=c.id;b.title=c.title;b.onclick=()=>{week=c.id;draw();};document.getElementById('week-filters').append(b);}
  input.oninput=draw;draw();LabUI.sourceList(document.getElementById('sources'));LabUI.footer();
})();
