"""将两轮实际 dev 回答、冻结计划和 AI 开发观察汇成可核查材料。"""
from pathlib import Path
import csv
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT/'evaluation/dev-checks'
read_json = lambda p: json.loads(p.read_text(encoding='utf-8-sig'))
hash_bytes = lambda b: hashlib.sha256(b).hexdigest()
notes = read_json(BASE/'teaching-review.notes.json')
cases = {x['id']:x for x in notes['cases']}
followups = {
    'K03': {'quote':'【R05】', 'observation':'r03 日志 3723 已使用可点击的 R05 原文引用来支持计分细节。',
            'remaining':'这是原题一次检查，不能据此保证所有后续引用都正确。'},
    'K05': {'quote':'通常应预期推理的准确性和速度一起明显受损',
            'observation':'r03 日志 3724 继续正确区分两个观测指标，但仍补入资料未明确给出的模型预测。',
            'remaining':'理论预测问题未完全解决，继续保留为当前局限，不记录为修复通过。'},
}
rows, source_hashes = [], {}
for round_id, expected in [('r01',12),('r02',6),('r03',2)]:
    plan_path=BASE/f'teaching-{round_id}.plan.json'
    response_path=BASE/f'teaching-{round_id}.responses.json'
    plan,report=read_json(plan_path),read_json(response_path)
    assert report['plan_sha256']==hash_bytes(plan_path.read_bytes())
    assert len(report['rows'])==expected and report['labels_written']==0
    for cond in plan['conditions']:
        system=(ROOT/cond['file']).read_text(encoding='utf-8-sig')
        assert hash_bytes(system.encode())==cond['systemHash']
    by_id={t['id']:t for t in plan['tests']}
    for row in report['rows']:
        assert row['status']=='complete' and row['student_label'] is None
        assert row['q']==by_id[row['test_id']]['q']
        comment=cases[row['test_id']]
        excerpt=followups[row['test_id']]['quote'] if round_id=='r03' else comment['quotes'][row['condition']]
        for text in excerpt if isinstance(excerpt,list) else [excerpt]:
            assert text in row['reply'],(row['test_id'],row['condition'],text)
        review=followups[row['test_id']] if round_id=='r03' else comment
        rows.append({**row,'source_file':str(response_path.relative_to(ROOT)),
                     'ai_observation':review.get('observation',comment['observation']),'ai_remaining':review.get('remaining',comment['remaining']),
                     'reply_sha256':hash_bytes(row['reply'].encode())})
    source_hashes[str(plan_path.relative_to(ROOT))]=hash_bytes(plan_path.read_bytes())
    source_hashes[str(response_path.relative_to(ROOT))]=hash_bytes(response_path.read_bytes())
assert len({r['log_id'] for r in rows})==20

columns=['condition','test_id','type','q','reply','log_id','latency_ms','systemHash','reply_sha256',
         'requestedAt','completedAt','student_label','labelSynced','ai_observation','ai_remaining','source_file']
with (BASE/'teaching-comparison.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=columns,extrasaction='ignore');writer.writeheader();writer.writerows(rows)
conditions=['frozen_v2','teaching_r01','teaching_r02','teaching_r03']
stats={c:{'n':len([r for r in rows if r['condition']==c]),
          'mean_reply_chars':sum(len(r['reply']) for r in rows if r['condition']==c)/len([r for r in rows if r['condition']==c]),
          'mean_latency_ms':sum(r['latency_ms'] for r in rows if r['condition']==c)/len([r for r in rows if r['condition']==c])} for c in conditions}
for item in notes['cases']:
    if item['id'] in followups:item['followup']=followups[item['id']]
data={'schema':1,'kind':'development_checks_not_formal_scores','calls':20,'student_labels':0,
      'conditions':conditions,'statistics':stats,'cases':notes['cases'],'rows':rows,'source_sha256':source_hashes}
(BASE/'teaching-comparison.js').write_text('// 真实开发记录的只读展示，不参与模型请求。\nwindow.TEACHING_REVIEW = '+json.dumps(data,ensure_ascii=False,indent=2)+';\n',encoding='utf-8')
(BASE/'teaching-comparison.summary.json').write_text(json.dumps({k:v for k,v in data.items() if k not in ['rows','cases']},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

def cell(text):return text.replace('|','&#124;').replace('\n','<br>')
lines=['# 四项教学修订与真实开发对照','',
 '2026 年 12 月 13 日，学生明确要求落实此前提出的四项修正。AI 修改人设、知识卡和 W9 技能，编译成 teaching-r01。首轮实际对照发现理论推断仍过强，于是在同一授权范围内收紧表述，形成当前 teaching-r02。', '',
 '普通学习页和知识页已加载新构建。原正式 v1、v2 的回答、题集、参数、标签及 CSV 保持原样；评估台单独加载正式 v2 时的冻结知识，已有轮次仍使用各自快照，避免把后续构建误写成旧 v2。', '',
 '[网页查看全部回答](../teaching-results.html) · [十八条原始回答 CSV](../evaluation/dev-checks/teaching-comparison.csv) · [首轮 JSON](../evaluation/dev-checks/teaching-r01.responses.json) · [后续 JSON](../evaluation/dev-checks/teaching-r02.responses.json)', '',
 '## 实际修改与依据', '',
 '| 问题 | 实施位置及规则 | 理由 |', '|---|---|---|',
 '| 容量数字比较前后冲突 | 人设教学检查、W09-C05、W09-S09，先对齐任务、单位与控制条件 | 数值不同不能直接当作理论逻辑矛盾 |',
 '| 手机号分段例子不稳妥 | W09-C04、W09-K07，改用明确熟悉的成语，保留任务条件 | 格式熟悉不足以证明已形成心理单元，一次表现也不能判定 |',
 '| 双任务观察与推断混杂 | W09-S03 明确时间增加、错误率基本稳定；末尾检查要求说明理论假设 | 保持相关指标和解释边界，避免将简化预测扩成普遍必然结果 |',
 '| 生活情境补入未知条件 | W9 知识卡例子、W09-A02，先列未知，再条件分析并给可观察指标 | 不能直接假定编号无意义，也不能由一次情境确定唯一机制 |', '',
 '双任务趋势依据课堂材料 C3 第 7 页。组块研究的计分细节已核对 [Chen 与 Cowan 原文方法及结果](https://pmc.ncbi.nlm.nih.gov/articles/PMC2693080/) 相关段落，详细访问层级见 [来源记录](./知识来源与核实.md)。自拟成语例子不冒称原实验刺激。', '',
 '实际文本差异见 [v2 至 r01](../evaluation/versions/v2_to_teaching_r01.diff) 和 [r01 至 r02](../evaluation/versions/teaching_r01_to_r02.diff)。[当前人设](./学习助手人设.md)、[W9 技能](../skills/W09_工作记忆_初稿.md)和运行编译数据已同步。', '',
 '## 调用设计和证据边界', '',
 '采用学生已确认的原题 K03、K04、K05、K10，另用 K01 检查普通学习、R03 检查代答边界。没有新拟正式测试题，也没有将参考答案发送给模型。首轮每题分别使用冻结 v2 和 r01，交替安排先后顺序，共十二次调用。看到 K05 的问题后，第二轮用 r02 检查相同六题，共六次调用。', '',
 '所有调用在课程端标为 dev，温度 0.3、输出上限 1200 token、每题独立会话。每条件每题仅一次，采用首个完整有效回答。本次没有重试。计划在对应调用开始前保存，十八个不同的 log_id、实际参数、提示词摘要和原始回答均保留，没有择优替换首轮结果。服务状态记录的模型标识为 deepseek-chat；这不能排除后台模型更新或其他未知变化。', '',
 '这是看过旧题后进行的针对性开发，对照题与训练知识高度相关。它不能证明新情境迁移、随机稳定性、全课程可靠性或学习收益。第二轮是在看到首轮后修订，不能当作完全独立的新样本验证。', '',
 '学生尚未对这些 dev 回答逐题给标签，CSV 中 student_label 留空，也没有写课程标签。以下均为明确标注身份的 AI 开发观察，不计算正式准确率。', '',
 '## 逐题实际变化', '',
 '| 题目 | 冻结 v2 重放日志 | r01 日志 | 当前 r02 日志 |', '|---|---:|---:|---:|']
for case in notes['cases']:
    trio={r['condition']:r for r in rows if r['test_id']==case['id']}
    lines.append('| '+case['id']+' | '+' | '.join(str(trio[c]['log_id']) for c in conditions[:3])+' |')
for case in notes['cases']:
    lines+=['','### '+case['id'],'',case['observation'],'', '**仍需注意。** '+case['remaining']]
    for condition in conditions:
        if condition not in case['quotes']:continue
        q=case['quotes'][condition]
        lines+=['',condition+' 原文摘录：'+'；'.join('“'+s+'”' for s in (q if isinstance(q,list) else [q]))]
lines+=['','## 对当前结果的判断','',
 '四项修正已进入实际运行版本，并有真实开发回答对应。组块例子、生活情境假设和双任务指标出现了所期望的变化，普通学习与代答边界两题未观察到新的失守。但容量比较的原文引用仍有定位不充分的问题，双任务解释仍采用简化的仓库假设，个别教学例子和文字也有瑕疵。不能将这些结果写成所有问题已解决。', '',
 '冻结 v2 的部分重放回答本身已比原正式回答更谨慎，说明随机生成也会改变表现，不能把全部差异归因于修改。报告中呈现改进、不充分和保留的问题，比只增加满分表格更能说明迭代过程。', '',
 '## 版本对应','',
 '| 构建 | 提示词 SHA-256 | 用途 |', '|---|---|---|']
for c in [read_json(BASE/'teaching-r01.plan.json')['conditions'][0],read_json(BASE/'teaching-r01.plan.json')['conditions'][1],read_json(BASE/'teaching-r02.plan.json')['conditions'][0],read_json(BASE/'teaching-r03.plan.json')['conditions'][0]]:
    lines.append('| '+c['id']+' | `'+c['systemHash']+'` | '+('原正式 v2 的冻结构建重放' if c['id']=='frozen_v2' else '后续开发修订')+' |')
lines+=['', '## 最新 r03 的两条定向检查', '',
        '前文十八条记录对应 r01、r02 阶段。当前普通学习使用 teaching-r03，另追加 K03、K05 两条真实 dev 回答，共二十条，原十八条保留。新增 R05 原文链接，不把计分细节只归到课堂页。', '']
for tid,item in followups.items():
    lines += [tid+'。'+item['observation']+' '+item['remaining'],'']
lines+=['教师要求的两份正式 CSV 仍对应原 v1、v2，新增开发 CSV 作为附加证据，分开说明。学生最终需审阅上述 AI 观察与报告解释，不能将 AI 观察写成第二名独立人工评分。', '']
(ROOT/'docs/教学修订与开发对照.md').write_text('\n'.join(lines).replace('形成当前 teaching-r02','形成第二次修订 teaching-r02').replace('十八条原始回答 CSV','二十条原始回答 CSV').replace('当前 r02 日志','第二次修订 r02 日志'),encoding='utf-8')
print(json.dumps({'responses':len(rows),'unique_logs':len({r['log_id'] for r in rows}),'csv_rows':len(rows),'student_labels':0,'all_excerpt_checks':'passed'},ensure_ascii=True))
