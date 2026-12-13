"""编译学生在聊天中确认的修改决策，供 file:// 页面关联既有 v1。

不添加回答、不改变标签、不调用模型。手工填写的分析不会被覆盖。
"""
from pathlib import Path
import json
import hashlib

ROOT = Path(__file__).resolve().parents[1]
plan = json.loads((ROOT / 'evaluation/iteration-plan.json').read_text(encoding='utf-8'))
content = (ROOT / 'knowledge-data.js').read_text(encoding='utf-8')
data = json.loads(content.split('window.AGENT_DATA = ', 1)[1].strip().removesuffix(';'))
assert hashlib.sha256(data['system'].encode('utf-8')).hexdigest() == plan['targetSystemHash']
assert plan['studentConfirmation'] == '按两项修改'

js = '''// 由 scripts/build-iteration-plan.py 生成。仅记录学生已在聊天中确认的决策。
(function () {
  'use strict';
  const plan = __PLAN__;
  window.APPROVED_ITERATION_PLAN = Object.freeze(plan);
  window.applyApprovedIterationPlan = function (runs) {
    if (!Array.isArray(runs) || CONFIG.PROJECT !== plan.project) return false;
    let changed = false;
    for (const run of runs) {
      if (run.id !== plan.baselineRunId || run.version !== 'v1' || run.project !== plan.project ||
          run.systemHash !== plan.baselineSystemHash || run.testHash !== plan.testHash ||
          !LabCore.summary(run).ready || run.analysis) continue;
      run.analysis = {
        problem: plan.problem, change: plan.change, reason: plan.reason,
        savedAt: plan.recordedAt, status: 'student_decision_recorded',
        decisionSource: plan.decisionSource, studentConfirmation: plan.studentConfirmation,
        draftedBy: plan.draftedBy, approvalId: plan.id
      };
      changed = true;
    }
    return changed;
  };
})();
'''.replace('__PLAN__', json.dumps(plan, ensure_ascii=False, indent=2))
(ROOT / 'iteration-plan.js').write_text(js, encoding='utf-8')
print('Approved iteration plan compiled; no model calls or label changes.')
