"""整理经过检查的独立上传目录。只复制本作业，不调用网络或修改正式数据。"""
from pathlib import Path
from datetime import datetime, timezone, timedelta
import hashlib
import json
import re
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / '.work' / 'GitHub提交' / 'SunQiaoyi-202411998159-hw3'
EXCLUDED = {'.work', '.git', '__pycache__', 'node_modules', 'engpsy-agent-starter'}
EXPECTED_CSV = {
    'eval_v1.csv': '3c634c53819755e2639045c01b6a36122dfa6cef9794a89b5e4da4cdfa9de2ab',
    'eval_v2.csv': 'd6126b07771665e02272aad36d60376496dfaae2a9a279065820cc1f5af8b128',
}
TEXT = {'.md', '.js', '.cjs', '.py', '.json', '.csv', '.txt', '.diff', '.html', '.css'}
PATTERNS = {
    'credential_value': re.compile(r'''(?i)(?:api[_-]?key|access[_-]?token|download[_-]?key|authorization|password|owner[_-]?key)[\s"']*[:=][\s"']+([A-Za-z0-9_./+\-=]{12,})'''),
    'token_format': re.compile(r'(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,})'),
}

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def main():
    # 目标不存在时创建；不覆盖已有提交目录，避免破坏人工编辑或 Git 历史。
    if TARGET.exists():
        raise SystemExit('上传目录已存在，请先检查，不自动覆盖。')
    files = []
    for p in sorted(ROOT.rglob('*')):
        rel = p.relative_to(ROOT)
        if not p.is_file() or set(rel.parts) & EXCLUDED or p.suffix.lower() in {'.zip', '.pyc'}:
            continue
        if p.suffix.lower() in TEXT:
            content = p.read_text(encoding='utf-8-sig')
            for category, pattern in PATTERNS.items():
                if pattern.search(content):
                    raise SystemExit(f'需人工复核凭据匹配，未创建目录：{rel.as_posix()} ({category})')
        if p.stat().st_size >= 100_000_000:
            raise SystemExit(f'超过单文件限制：{rel.as_posix()}')
        files.append((p, rel))
    for name, expected in EXPECTED_CSV.items():
        if digest(ROOT / name) != expected:
            raise SystemExit('正式 CSV 指纹变化，停止整理：' + name)
    TARGET.mkdir(parents=True)
    for p, rel in files:
        dest = TARGET / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, dest)
    # 原始备份已经过扫描，选入以支持来源指纹检查。其他未来备份继续默认忽略。
    backups = sorted((TARGET / 'evaluation' / 'local-backups').glob('*.json'))
    ignore = (TARGET / '.gitignore').read_text(encoding='utf-8-sig')
    ignore = ignore.replace('evaluation/local-backups/', 'evaluation/local-backups/*')
    ignore += '\n# 已核对的原始评估证据\n'
    ignore += ''.join('!evaluation/local-backups/' + p.name + '\n' for p in backups)
    (TARGET / '.gitignore').write_text(ignore, encoding='utf-8')
    for name, expected in EXPECTED_CSV.items():
        assert digest(TARGET / name) == expected
    entries = [
        {'path': p.relative_to(TARGET).as_posix(), 'bytes': p.stat().st_size, 'sha256': digest(p)}
        for p in sorted(TARGET.rglob('*')) if p.is_file()
    ]
    manifest = {
        'prepared_at': datetime.now(timezone(timedelta(hours=8))).isoformat(),
        'repository': 'BNU-EngPsy-Fall26/SunQiaoyi-202411998159-hw3',
        'runtime_build': '2026-12-13-teaching-r03',
        'formal_rows': {'v1': 15, 'v2': 15},
        'teaching_dev_rows': 20,
        'usability_status': '尚未回收参与者数据',
        'publication_status': '本地整理完成，远程发布尚未验证',
        'credential_pattern_scan': 'passed',
        'files': entries,
    }
    (TARGET / 'SUBMISSION_MANIFEST.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'directory': str(TARGET), 'files': len(entries) + 1, 'bytes': sum(f['bytes'] for f in entries), 'csv_hashes': EXPECTED_CSV}, ensure_ascii=False))

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
