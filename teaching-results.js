(function(){
  'use strict';
  const {el,rich}=LabUI,data=window.TEACHING_REVIEW,holder=document.getElementById('teaching-cases');
  const names={frozen_v2:'冻结 v2 重放',teaching_r01:'第一次教学修订 r01',teaching_r02:'第二次教学修订 r02',teaching_r03:'当前教学修订 r03'};
  for(const item of data.cases){
    const section=el('section','panel');section.append(el('h2','',item.id+' · '+item.change));
    const rows=data.conditions.map(c=>data.rows.find(r=>r.test_id===item.id&&r.condition===c)).filter(Boolean);
    section.append(el('p','',rows[0].q),el('h3','','AI 开发观察'),el('p','',item.observation),el('h3','','仍需注意'),el('p','',item.remaining));
    if(item.followup)section.append(el('h3','','最新 r03 检查'),el('p','',item.followup.observation),el('p','',item.followup.remaining));
    for(const r of rows){
      const detail=el('details','sources-details');detail.append(el('summary','',names[r.condition]+' · 日志 '+r.log_id+' · '+(r.latency_ms/1000).toFixed(2)+' 秒'));
      const body=el('div','message-body');rich(body,r.reply);detail.append(body,el('p','small','提示词 '+r.systemHash+'；学生标签未填写；AI 观察不作为正式评分。'));section.append(detail);
    }
    holder.append(section);
  }
  LabUI.footer();
})();
