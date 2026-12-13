"""把学生已导出的真实两轮记录编译为可直接加载的 JS，不依赖跨文件存储。

校验归档原文件及 CSV 指纹，不调用模型，不生成或修改标签。
"""
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
runs, sources = [], []
for version, receipt_name in [('v1', 'v1_student_revision_receipt.json'), ('v2', 'v2_archive_receipt.json')]:
    receipt = json.loads((ROOT / 'evaluation/reviews' / receipt_name).read_text(encoding='utf-8'))
    raw = (ROOT / receipt['source_backup']).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == receipt['source_sha256']
    assert hashlib.sha256((ROOT / receipt['csv']).read_bytes()).hexdigest() == receipt['csv_sha256']
    envelope = json.loads(raw.decode('utf-8-sig'))
    run = next(r for r in envelope['runs'] if r['id'] == receipt['run_id'])
    assert run['version'] == version and run['project'] == 'JTJSAP'
    assert len(run['tests']) == len(run['records']) == 15
    assert all(r['status'] == 'complete' and r['labelSynced'] for r in run['records'].values())
    assert hashlib.sha256(run['system'].encode('utf-8')).hexdigest() == run['systemHash']
    runs.append(run)
    sources.append({'version': version, 'runId': run['id'], 'exportedAt': envelope['exportedAt'],
                    'backupSHA256': receipt['source_sha256'], 'csv': './' + receipt['csv']})
assert runs[0]['tests'] == runs[1]['tests'] and runs[0]['params'] == runs[1]['params']
archive = {'schema': 1, 'project': 'JTJSAP', 'description': '学生提供并已核对的 v1、v2 真实导出备份',
           'syncStatus': '备份记录的同步状态，本次未重新核验服务器', 'sources': sources, 'runs': runs}
(ROOT / 'evaluation/results-archive.js').write_text(
    '// 由 scripts/build-results-archive.py 从真实备份生成，只在结果页加载。\n'
    'window.EVAL_ARCHIVE = ' + json.dumps(archive, ensure_ascii=False, indent=2) + ';\n', encoding='utf-8')
print('Compiled 2 actual evaluation runs and 30 original answers; no model calls or label changes.')
