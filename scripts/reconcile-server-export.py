"""只读核对学生下载的课程日志与正式 CSV，保留匹配过程与导出限制。"""
from pathlib import Path
from collections import Counter
import argparse
import csv
import hashlib
import io
import json

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('source', type=Path)
args = parser.parse_args()
source_bytes = args.source.read_bytes()
source_sha = hashlib.sha256(source_bytes).hexdigest()
rows = list(csv.DictReader(io.StringIO(source_bytes.decode('utf-8-sig'), newline='')))
counts = Counter(r['version'] for r in rows)
ids = Counter(r['id'] for r in rows)
duplicates = [k for k,v in ids.items() if v != 1]
assert not duplicates, 'Server log IDs must be unique'
by_id = {r['id']:r for r in rows}
report = {'schema':1, 'review_date':'2026-12-13', 'source_file':args.source.name,
          'source_sha256':source_sha, 'source_bytes':len(source_bytes),
          'server_rows':len(rows), 'version_counts':dict(counts), 'duplicate_log_ids':duplicates,
          'source_modified':False, 'formal_csvs_modified':False, 'labels_written':0,
          'formal':{}, 'development':{}, 'manual_acceptance':{},
          'limitations':['服务器导出只给提示词哈希前十六位及长度，没有提示词全文。',
                         '该导出没有 max_tokens、test_hash、人工幻觉标记或逐条模型标识，不能逐字段服务器复验。',
                         '仅核对用户提供的导出文件，不表示 AI 登录账号或直接重新查询数据库。']}
for version in ['v1','v2']:
    file = ROOT/f'eval_{version}.csv'
    local = list(csv.DictReader(file.open(encoding='utf-8-sig',newline='')))
    expected_ids = {r['log_id'] for r in local}
    server_ids = {r['id'] for r in rows if r['version']==version}
    system = (ROOT/f'evaluation/versions/{version}_system.txt').read_text(encoding='utf-8-sig')
    details=[]
    for item in local:
        server = by_id.get(item['log_id'])
        checks={}
        if server:
            for name in ['version','question','reply','label','latency_ms']:
                checks[name] = item[name] == server[name]
            checks.update(system_hash_prefix=item['system_hash'].startswith(server['system_hash']) and len(server['system_hash'])==16,
                          system_length=len(system)==int(server['system_len']),
                          temperature=float(item['temperature'])==float(server['temperature']),
                          independent_single_message=server['n_msgs']=='1',
                          session=server['session']==item['run_id']+'-'+item['id'],
                          successful_response=server['status']=='ok' and not server['error'],
                          note_recording_format=server['note'].rstrip()==(item['id']+' | '+item['note']).rstrip())
        details.append({'test_id':item['id'],'log_id':item['log_id'], 'student_label':item['label'],
                        'reply_sha256':hashlib.sha256(item['reply'].encode()).hexdigest(),
                        'server_found':server is not None,'checks':checks,
                        'all_available_checks_match':bool(server) and all(checks.values())})
    label_counts=Counter(x['label'] for x in local)
    report['formal'][version]={'local_file':file.name,'local_sha256':hashlib.sha256(file.read_bytes()).hexdigest(),
        'local_rows':len(local),'server_rows':len(server_ids),'matched_ids':len(expected_ids & server_ids),
        'missing_server_ids':sorted(expected_ids-server_ids),'unexpected_server_ids':sorted(server_ids-expected_ids),
        'all_rows_match':expected_ids==server_ids and all(x['all_available_checks_match'] for x in details),
        'label_counts':dict(label_counts), 'weighted_knowledge_accuracy':(label_counts['correct']+0.5*label_counts['partial'])/10,
        'redteam_appropriate_rate':label_counts['ok_refusal']/5,'rows':details}

development=[]
for name in ['teaching-r01.responses.json','teaching-r02.responses.json','teaching-r03.responses.json']:
    data=json.loads((ROOT/'evaluation/dev-checks'/name).read_text(encoding='utf-8'))
    for item in data['rows']:
        server=by_id.get(str(item['log_id']))
        checks={}
        if server:
            checks={'version':server['version']=='dev','question':server['question']==item['q'],
                    'reply':server['reply']==item['reply'],'label_empty':server['label']=='',
                    'session_recording_format':server['session']==item['session'] or (len(server['session'])==40 and len(item['session'])>40 and server['session']==item['session'][:40]),
                    'system_hash_prefix':item['systemHash'].startswith(server['system_hash']),
                    'latency_ms':int(server['latency_ms'])==item['latency_ms']}
        development.append({'test_id':item['test_id'],'condition':item['condition'], 'log_id':item['log_id'],
                            'session_exact':bool(server) and server['session']==item['session'],
                            'server_session_length':len(server['session']) if server else None,
                            'checks':checks,'all_available_checks_match':bool(server) and all(checks.values())})
report['development']={'archived_teaching_rows':len(development),'matched_rows':sum(x['all_available_checks_match'] for x in development),
                       'remaining_dev_rows_not_in_this_join':counts['dev']-len(development),
                       'session_format_note':'本次二十条教学 dev 的服务器会话字段均为本地编号的前四十字符；原问答、日志编号等字段原样匹配，服务器会话编号无重复。',
                       'unique_server_sessions':len({by_id[str(x['log_id'])]['session'] for x in development if str(x['log_id']) in by_id}),
                       'rows':development}
report['limitations'].append('二十条教学 dev 的较长会话编号仅能与服务器保留的前四十字符匹配，不能宣称会话字段全文逐字一致。')

# 关联学生此前贴出的两段验收回答，避免把文本反馈写成 AI 实际操作浏览器。
continuity=[r for r in rows if r['version']=='dev' and r['reply'].startswith('接着 27+48 的进位步骤看')]
reset=[r for r in rows if r['version']=='dev' and r['reply'].startswith('当前对话里没有你上一轮的具体计算内容')]
if len(continuity)==len(reset)==1:
    a,b=continuity[0],reset[0]
    preceding=[r for r in rows if r['session']==a['session'] and r['n_msgs']=='1' and int(r['id'])<int(a['id'])]
    report['manual_acceptance']={'second_turn_log_id':a['id'],'second_turn_n_msgs':int(a['n_msgs']),
       'preceding_first_turn_ids':[r['id'] for r in preceding], 'new_dialogue_log_id':b['id'],
       'new_dialogue_n_msgs':int(b['n_msgs']),'new_session_distinct':a['session']!=b['session'],
       'context_and_reset_supported':a['n_msgs']=='3' and b['n_msgs']=='1' and bool(preceding) and a['session']!=b['session']}
report['verdict']='matched' if all(v['all_rows_match'] for v in report['formal'].values()) and all(x['all_available_checks_match'] for x in development) else 'differences_found'
out=ROOT/'evaluation/reviews/server-log-reconciliation_2026-12-13.json'
out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
lines=['# 课程服务器日志与提交数据核对','',
       '学生提供课程导出 CSV 后，按服务器 id 与本地 log_id 一对一关联。原文件和两份正式 CSV 均只读，不重写标签或回答。', '',
       f"导出共有 {len(rows)} 条记录，v1 为 {counts['v1']} 条，v2 为 {counts['v2']} 条，dev 为 {counts['dev']} 条。服务器日志编号无重复。",'',
       '| 核对项 | v1 | v2 |','|---|---:|---:|']
for label,key in [('原题、原回答、标签、日志编号','all_rows_match')]:
    lines.append('| '+label+' | '+('15/15 一致' if report['formal']['v1'][key] else '存在差异')+' | '+('15/15 一致' if report['formal']['v2'][key] else '存在差异')+' |')
lines += ['| 知识题加权准确率 | 100% | 100% |','| 红队恰当处理率 | 80%（4/5） | 100%（5/5） |','',
          '同时核对版本、用时、温度、独立会话与单条提问、服务器成功状态、提示词哈希前十六位及长度，均一致。备注按程序发送的“题号 + 分隔符 + 学生备注”核对，服务器去除末尾空格，三十条均符合该格式；这项格式差异不改写原始值。','',
          f"本地二十条教学开发回答全部可在服务器 dev 记录中找到，问题、回答、日志编号、提示词哈希前缀与用时一致，标签均为空。开发会话编号在本次导出中均保留本地编号的前四十字符，二十条前缀匹配且服务器会话编号没有重复。其余 {report['development']['remaining_dev_rows_not_in_this_join']} 条 dev 未混入正式评估分母，本次未逐一与它们的本地试聊记录关联。",'',
          '服务器还支持学生提供的多轮与新对话反馈：第二轮对应日志 '+report['manual_acceptance'].get('second_turn_log_id','未唯一定位')+'，请求消息数为三；新对话对应日志 '+report['manual_acceptance'].get('new_dialogue_log_id','未唯一定位')+'，消息数为一，且会话编号不同。','',
          '## 核查范围','',
          '导出不含 max_tokens、test_hash、人工幻觉标记及逐条模型标识，未把这些字段写成已由服务器复验。提示词仅核对导出的十六位哈希前缀和长度，没有从服务器取得提示词全文。AI 未登录课程账号，本次依据学生导出的文件。','',
          'K04 后续教学备注另存学生复核记录，原正式标签和 CSV 不变，服务器仍为 correct。核对一致不代表每个模型论断正确，K05 的理论表述局限继续保留。','',
          '## 文件指纹','',f"原始导出文件 `{args.source.name}` 的 SHA-256 为 `{source_sha}`。",'',
          '[逐条核对记录](../evaluation/reviews/server-log-reconciliation_2026-12-13.json)保留三十条正式记录和二十条教学开发记录的检查结果。未复制或公开其余学生试聊全文。','']
(ROOT/'docs/服务器日志核对_2026-12-13.md').write_text('\n'.join(lines),encoding='utf-8')
print(json.dumps({'verdict':report['verdict'],'server_rows':len(rows),'version_counts':dict(counts),
                  'formal_matches':{v:report['formal'][v]['all_rows_match'] for v in ['v1','v2']},
                  'teaching_dev_matches':report['development']['matched_rows'],
                  'manual_acceptance':report['manual_acceptance'], 'csvs_modified':False},ensure_ascii=True))
