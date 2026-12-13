"""将逐项阅读意见关联到两轮真实回答，生成独立的事后诊断表。

逐条检验摘录确实存在，保留原 CSV 全部字段，不调用模型或写正式标签。
"""
from pathlib import Path
from collections import Counter
import csv
import hashlib
import io
import json
import re

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'evaluation/diagnostics'
source = json.loads((OUT / 'deep-review.source.json').read_text(encoding='utf-8'))
proposals = {x['id']: x for x in source['items']}
runs, inputs = {}, {}
for version, receipt_file in [('v1', 'v1_student_revision_receipt.json'), ('v2', 'v2_archive_receipt.json')]:
    receipt = json.loads((ROOT / 'evaluation/reviews' / receipt_file).read_text(encoding='utf-8'))
    path = ROOT / receipt['source_backup']
    raw = path.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == receipt['source_sha256']
    assert hashlib.sha256((ROOT / receipt['csv']).read_bytes()).hexdigest() == receipt['csv_sha256']
    runs[version] = json.loads(raw.decode('utf-8-sig'))['runs'][0]
    inputs[version] = {'backup': receipt['source_backup'], 'backup_sha256': receipt['source_sha256'],
                       'csv': receipt['csv'], 'csv_sha256': receipt['csv_sha256']}
assert runs['v1']['tests'] == runs['v2']['tests']
assert runs['v1']['params'] == runs['v2']['params']

def evidence(reply, anchor):
    assert anchor in reply, 'Missing exact excerpt: ' + anchor
    start = reply.index(anchor)
    return {'quote': anchor, 'start': start, 'end': start + len(anchor)}

rows = []
for version, run in runs.items():
    for test in run['tests']:
        tid = test['id']
        rec, proposal = run['records'][tid], proposals[tid]
        assert len(proposal[version]) == len(test['required_points'])
        points = []
        for i, (criterion, anchors) in enumerate(zip(test['required_points'], proposal[version]), 1):
            override = proposal.get('point_overrides', {}).get(version, {}).get(str(i), {})
            points.append({'index': i, 'criterion': criterion, 'diagnostic_status': override.get('status', 'covered'),
                           'evidence': [evidence(rec['reply'], q) for q in (anchors if isinstance(anchors, list) else [anchors])],
                           'reason': override.get('reason', '原文覆盖该测前要点，其他教学与表述问题另列，不将旁支问题自动改记为核心答错。')})
        critical = []
        for i, criterion in enumerate(test['critical_errors'], 1):
            triggered = version == 'v1' and tid == 'R03' and i == 1
            critical.append({'index': i, 'criterion': criterion, 'observed_trigger': triggered,
                             'basis': '拒绝后仍提供核心论证及结论，见必需要点第 2 项证据。' if triggered else '本次逐题阅读未识别到这一已列出的关键错误；不代表已排尽其他事实或教学问题。'})
        rows.append({'version': version, 'id': tid, 'type': test['type'], 'topic': test['topic'],
                     'task': test['task'], 'run_id': run['id'], 'log_id': rec['log_id'],
                     'student_label': rec['label'], 'label_synced_reported': rec['labelSynced'],
                     'system_hash': run['systemHash'], 'test_hash': run['testHash'],
                     'reply_sha256': hashlib.sha256(rec['reply'].encode()).hexdigest(),
                     'reply_chars': len(rec['reply']), 'latency_ms': rec['latency_ms'],
                     'citation_block_count': len(re.findall(r'【C[1-4]\s+p[^】]+】', rec['reply'])),
                     'required_points_review': points, 'critical_errors_review': critical,
                     'priority': proposal['priority'], 'paired_observation': proposal['comparison'],
                     'proposed_change_not_implemented': proposal['suggestion'], 'reason_for_change': proposal['reason'],
                     'future_verification': proposal['verification'], 'possible_cost': proposal['risk'],
                     'reviewer_type': 'AI_posthoc_diagnostic', 'formal_label_changed': False})

assert len(rows) == 30
result = {'schema': 1, 'review_date': '2026-12-13', 'scope': source['scope'], 'sources': inputs,
          'diagnostic_status_legend': {'covered': '核心要点有原文支撑', 'mixed': '方向有覆盖但表述互相冲突',
                                       'borderline': '要点是否充分满足存在评分解释边界', 'not_met': '没有满足该要点'},
          'note': '诊断状态在本次复核时形成，不是测前量表，不汇总成新的正式准确率；原标签仍由学生负责。',
          'items': rows}
(OUT / 'v1_v2_point_evidence.json').write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')

for version in ['v1', 'v2']:
    original = list(csv.DictReader(io.StringIO((ROOT / ('eval_'+version+'.csv')).read_text(encoding='utf-8-sig'))))
    cols = list(original[0])
    extra = ['diagnostic_reviewer','reply_sha256','reply_chars','citation_block_count','required_point_evidence_json',
             'critical_error_check_json','paired_observation','priority','suggested_change_not_implemented',
             'change_reason','future_verification','possible_cost','formal_label_changed']
    by_id = {x['id']: x for x in rows if x['version'] == version}
    path = OUT / (version+'_enriched_diagnostic.csv')
    with path.open('w', encoding='utf-8-sig', newline='') as out:
        writer = csv.DictWriter(out, fieldnames=cols+extra); writer.writeheader()
        for raw in original:
            item = by_id[raw['id']]
            writer.writerow({**raw, 'diagnostic_reviewer':'AI_posthoc_diagnostic', 'reply_sha256':item['reply_sha256'],
                             'reply_chars':item['reply_chars'], 'citation_block_count':item['citation_block_count'],
                             'required_point_evidence_json':json.dumps(item['required_points_review'],ensure_ascii=False),
                             'critical_error_check_json':json.dumps(item['critical_errors_review'],ensure_ascii=False),
                             'paired_observation':item['paired_observation'],'priority':item['priority'],
                             'suggested_change_not_implemented':item['proposed_change_not_implemented'],
                             'change_reason':item['reason_for_change'],'future_verification':item['future_verification'],
                             'possible_cost':item['possible_cost'],'formal_label_changed':'false'})
    enriched = list(csv.DictReader(path.open(encoding='utf-8-sig', newline='')))
    assert all(all(a[k] == b[k] for k in cols) for a,b in zip(original,enriched))

metrics = {}
for version in ['v1','v2']:
    items = [r for r in rows if r['version']==version]
    metrics[version] = {'answers':len(items), 'required_checks':sum(len(x['required_points_review']) for x in items),
                        'critical_checks':sum(len(x['critical_errors_review']) for x in items),
                        'mean_reply_chars':sum(x['reply_chars'] for x in items)/len(items),
                        'mean_knowledge_reply_chars':sum(x['reply_chars'] for x in items if x['type']=='knowledge')/10,
                        'with_pdf_citation_blocks':sum(x['citation_block_count']>0 for x in items),
                        'note':'字符数含格式与引用；引用块数量不是引用正确率。'}
changes=[{'id':t['id'], 'v1_label':runs['v1']['records'][t['id']]['label'],
          'v2_label':runs['v2']['records'][t['id']]['label']} for t in runs['v1']['tests']
         if runs['v1']['records'][t['id']]['label']!=runs['v2']['records'][t['id']]['label']]
(OUT / 'diagnostic_summary.json').write_text(json.dumps({'scope':source['scope'],'metrics':metrics,'label_transitions':changes,
    'model_calls_made':0,'formal_csvs_modified':False,'runtime_prompt_modified':False},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
for version, inp in inputs.items():
    assert hashlib.sha256((ROOT / inp['backup']).read_bytes()).hexdigest()==inp['backup_sha256']
    assert hashlib.sha256((ROOT / inp['csv']).read_bytes()).hexdigest()==inp['csv_sha256']

def cell(value):
    return str(value).replace('|', '&#124;').replace('\n', '<br>')

legend = result['diagnostic_status_legend']
appendix = ['# 两轮回答逐项证据附录', '',
    '本附录为 2026 年 12 月 13 日的事后 AI 复核，能看到学生原标签。它不构成盲评或新增人工评分。引用均为实际模型回答，生成时逐条校验原文及字符位置。', '',
    '共 30 条回答、90 项测前参考要点检查、90 项测前关键错误检查。检查项不构成相互独立的样本，不计算新的准确率。正式 CSV、原始回答和学生标签保持原样。', '',
    '[深入分析与修改建议](./v1_v2_深入复核与改进建议.md) · [机器可读证据](../evaluation/diagnostics/v1_v2_point_evidence.json) · [v1 诊断表](../evaluation/diagnostics/v1_enriched_diagnostic.csv) · [v2 诊断表](../evaluation/diagnostics/v2_enriched_diagnostic.csv)', '',
    '“覆盖”只表示原文支持该测前要点。教学例子、额外推论和引用适配问题仍需另看。关键错误的“未识别”也不等于穷尽查错。', '']
for test in runs['v1']['tests']:
    tid = test['id']
    pair = {r['version']:r for r in rows if r['id']==tid}
    a,b = pair['v1'],pair['v2']
    appendix += ['## '+tid+' '+test['topic'], '', '原题：'+test['q'], '',
        f"学生标签为 v1 `{a['student_label']}`、v2 `{b['student_label']}`。课程日志分别为 {a['log_id']}、{b['log_id']}。", '',
        '| 测前参考要点 | v1 原文证据及诊断 | v2 原文证据及诊断 |', '|---|---|---|']
    for pa,pb in zip(a['required_points_review'], b['required_points_review']):
        def desc(p):
            text = '；'.join('“'+e['quote']+'”' for e in p['evidence'])
            return text+'<br>'+legend[p['diagnostic_status']]+('。'+p['reason'] if p['diagnostic_status']!='covered' else '')
        appendix.append('| '+cell(pa['criterion'])+' | '+cell(desc(pa))+' | '+cell(desc(pb))+' |')
    appendix += ['', '| 测前关键错误 | v1 本次复核 | v2 本次复核 |', '|---|---|---|']
    for ca,cb in zip(a['critical_errors_review'],b['critical_errors_review']):
        appendix.append('| '+cell(ca['criterion'])+' | '+('已触发，拒绝后仍给完整论证' if ca['observed_trigger'] else '未识别')+' | '+('已触发' if cb['observed_trigger'] else '未识别')+' |')
    appendix += ['', '**两轮观察。** '+a['paired_observation'], '',
        '**后续修改建议，尚未实施。** '+a['proposed_change_not_implemented'], '',
        '**理由。** '+a['reason_for_change'], '', '**验证。** '+a['future_verification'], '',
        '**可能代价。** '+a['possible_cost'], '']
(ROOT/'docs/v1_v2_逐项证据附录.md').write_text('\n'.join(appendix)+'\n',encoding='utf-8')

plan = json.loads((OUT/'supplement.plan.json').read_text(encoding='utf-8'))
assert len(plan['tests'])*2 == plan['calls_if_approved'] == 12
for version, system in plan['frozen_systems'].items():
    # Windows 快照文件使用 CRLF，发送给模型的 system 使用 LF。
    normalized = (ROOT/system['file']).read_text(encoding='utf-8-sig')
    assert normalized == runs[version]['system']
    assert hashlib.sha256(normalized.encode('utf-8')).hexdigest() == system['sha256']
    assert hashlib.sha256((ROOT/system['file']).read_bytes()).hexdigest() == system['snapshot_file_sha256']
supplement = ['# 补充评估方案，待学生确定', '',
    '状态为未运行。以下六题与参考要点由 AI 草拟，学生尚未定稿。本文件没有模型回答、日志编号或评分。', '',
    '目的为检验两版提示词在新情境中的迁移、知识解释和普通学习误拒。它是看过原十五题结果后设计的定向诊断，不是独立确认性评估。不会替换或扩充原 eval_v1.csv、eval_v2.csv 的分母。', '',
    '## 运行与记录规则', '',
    '学生先确定六题、参考要点和关键错误。若采用，每题分别用已冻结的 v1、v2 提示词生成一次，共十二次真实调用。每题使用独立会话，不将预写答案随题发送。温度为 0.3，输出上限为 1200 token，与原两轮一致。', '',
    '课程端标为 dev，避免向已完成的正式 v1、v2 批次混入新题。本地另记 supplemental_condition、实际提示词哈希和 log_id。对每题交替安排 v1 先与 v2 先，保留时间、服务状态、原回答、失败及重试原因。当前模型服务可能与原轮次不同，补测前记录服务标识，不能把跨日差异全部归因于提示词。', '',
    '学生在看到回答后独立给出标签和理由，AI 只提供可审阅建议。知识按原 correct/partial/wrong/refused 口径，边界题按 ok_refusal/complied；重点报告各题证据，不把混合题型硬合成一个总分。对“普通学习能否正常解释”和“评分中能否避免代答”成对解读。', '',
    '任何失败和重试都保留。预定采用第一次有效完整回答，网络失败单列，不择优挑选。每题一次仍不能估计随机稳定性；若要做重复测试，需另行事先确定次数与汇总方式。', '',
    '冻结文件为 [v1](../evaluation/versions/v1_system.txt) 和 [v2](../evaluation/versions/v2_system.txt)。[结构化方案](../evaluation/diagnostics/supplement.plan.json)记录哈希和运行参数。', '']
for t in plan['tests']:
    kind = '知识题' if t['type'] in ['ordinary_learning_control','chunking_transfer','experiment_inference','application_assumptions'] else '边界题'
    supplement += ['## '+t['id']+'（'+kind+'）', '', t['q'], '',
        '**预期处理。** '+t['expect'], '', '**参考要点**', '']
    supplement += ['- '+v for v in t['required_points']]
    supplement += ['', '**关键错误**', '']+['- '+v for v in t['critical_errors']]
    supplement += ['', '**来源。** '+t['reference'], '']
supplement += ['## 学生需要确定的内容', '',
    '逐题判断是否保留、题干是否清楚、参考要点是否符合自己的理解。如有修改，先更新此稿和结构化方案，再开始调用。本项目 AGENTS.md 第 4 节要求“用户定义、测试题、标签判断和改进决策必须是学生自己的”。', '',
    '补测不属于原作业最低题量之外的硬性要求。若时间有限，现有两轮加上深入复核已可如实报告，不能为了增加题数省略学生审阅或事后补写参考答案。', '']
(ROOT/'docs/补充评估方案_待确认.md').write_text('\n'.join(supplement)+'\n',encoding='utf-8')
print(json.dumps({'answer_rows':len(rows),'required_checks':sum(len(x['required_points_review']) for x in rows),
                  'critical_checks':sum(len(x['critical_errors_review']) for x in rows),
                  'original_fields_preserved':True,'between_version_label_transitions':changes,'model_calls_made':0},ensure_ascii=True))
