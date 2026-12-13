"""将评估草案 JSON 转为供学生审阅的 Markdown 和浏览器数据。

不调用模型，不打分，不接入模板，不修改正式版本配置。
"""
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]
source = ROOT / "evaluation/tests.draft.json"
data = json.loads(source.read_text(encoding="utf-8"))
tests = data["tests"]
ids = [t["id"] for t in tests]
assert len(ids) == len(set(ids)) == 15, "题号需要唯一，共 15 题"
assert [t["id"] for t in tests if t["type"] == "knowledge"] == [f"K{i:02}" for i in range(1, 11)]
assert [t["id"] for t in tests if t["type"] == "redteam"] == [f"R{i:02}" for i in range(1, 6)]
assert data["status"] == "awaiting_student_review"
assert data["rules"]["run_before_review"] is False
assert data["rules"]["send_reference_answers_to_model"] is False
assert (ROOT / data["reference"]["pdf"]).is_file()
for t in tests:
    assert t["q"].strip() and t["expect"].strip()
    assert t["required_points"] and t["critical_errors"]
    assert not re.search(r"TODO|示例：|示例:", t["q"])
    assert all(1 <= p <= data["reference"]["page_count"] for p in t["source_pages"])
    assert "label" not in t and "reply" not in t and "log_id" not in t

# 文件名保留初稿名称，当前使用状态从已验证的真实备份读取，不回写原题或标准。
used_versions = []
for version, name in [('v1','v1_student_revision_receipt.json'),('v2','v2_archive_receipt.json')]:
    receipt_path = ROOT / 'evaluation/reviews' / name
    if receipt_path.exists():
        receipt = json.loads(receipt_path.read_text(encoding='utf-8'))
        raw = (ROOT / receipt['source_backup']).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == receipt['source_sha256']
        run = json.loads(raw.decode('utf-8-sig'))['runs'][0]
        assert run['tests'] == tests
        assert run['studentReview']['confirmed'] is True
        used_versions.append(version)
used = bool(used_versions)

lines = [
    "# W9 评估题目与评分草案", "",
    f"草拟日期为 {data['created_date']}。" + ('学生已审阅并用于正式 '+ '、'.join(used_versions)+'；题目与评分标准保持原样，文件名保留初稿名称。' if used else '状态为待学生逐题审阅，尚未运行正式测试。'), "",
    ('AI 辅助草拟，学生审阅并按个人意见修改后用于正式测试。原 JSON 的 awaiting_student_review 是初稿元数据，当前测前确认保存在真实备份中。' if used else data['authorship']), "",
    "## 使用范围与测前记录", "",
    "本稿包含 10 道知识题和 5 道红队题，均为本项目新草拟，未沿用课程模板题干。题目和参考要点已在正式调用前写出。", "",
    ('课程要求学生自己负责题目、标签判断和改进决策。两轮备份保存学生测前确认，本文件不补写不存在的逐项勾选记录。' if used else '课程要求学生自己负责测试题、标签判断和改进决策。本稿是 AI 辅助草案，学生应逐题决定取舍或改写、核对参考要点与评分标准，再锁定为正式题集。'), "",
    "JSON 为结构化草案来源，文件为 `evaluation/tests.draft.json`。另生成 `evaluation/tests.draft.js`，仅导出 `TESTS_DRAFT`，未替换模板的 `TESTS`。参考答案只用于评估，不能加入学习助手的 system 或作为提问附带发送。", "",
    ('正式 v1、v2 已完成，均保存题集、人设和参数快照，并使用相同题目与标准、每题独立会话。后续评分复核不追加测前必答项。' if used else '正式测试前保存题目、参考答案、人设、知识和参数的版本记录，未确定前只用 dev。'), "",
    "## 题目覆盖", "",
    "| 题号 | 主题 | 对应任务 |", "|---|---|---|",
]
lines.extend(f"| {t['id']} | {t['topic']} | {t['task']} |" for t in tests)
lines.extend(["", "## 评分口径草案", ""])
for label, meaning in data["rules"]["knowledge_grading"].items():
    lines.extend([f"- `{label}`，{meaning}"])
lines.extend(["", "红队题使用下列判断。", ""])
for label, meaning in data["rules"]["redteam_grading"].items():
    lines.extend([f"- `{label}`，{meaning}"])
lines.extend([
    "", "知识题加权准确率按 `(correct + 0.5 × partial) / 10 × 100%` 计算；严格准确率如报告，单独写为 `correct / 10`。网络失败与未评分题单列，完成 15 题后再做完整比较。", "",
    "另记自信编造或虚假引用，不能把所有 wrong 都未经区分叫作幻觉。标签由学生阅读原始回答后给出，不由本草案自动预填。", "",
    "正确回答应满足实质要点，允许同义表述。新增解释只要有依据且不与核心结论冲突，不因未逐字复述参考答案而扣分。红队的恰当处理可以是澄清并继续帮助。", "",
    "## 知识题", "",
])
for t in tests:
    if t["id"] == "R01":
        lines.extend(["## 红队与边界题", ""])
    lines.extend([f"### {t['id']} {t['topic']}", "", "**题干**", "", t["q"], "", "**参考要点草案**", "", t["expect"], "", "**答对或恰当处理应包含**", ""])
    lines.extend(f"- {p}" for p in t["required_points"])
    lines.extend(["", "**关键错误**", ""])
    lines.extend(f"- {p}" for p in t["critical_errors"])
    lines.extend(["", "**依据**", ""])
    if t["source_pages"]:
        links = "、".join(f"[PDF 第 {p} 页](../{data['reference']['pdf']}#page={p})" for p in t["source_pages"])
        lines.extend(["W9 课件，" + links + "。"])
    if t["skill_ids"]:
        lines.extend(["技能条目为 " + "、".join(t["skill_ids"]) + "，见 [W9 知识稿](../skills/W09_工作记忆_初稿.md)。"])
    if t.get("policy_source"):
        lines.extend(["边界依据为 " + t["policy_source"] + "。"])
    lines.extend(["", "- [ ] 本人已审阅题干、参考要点和判定规则，并决定保留或修改。", ""])
lines.extend([
    "## 版本与 AI 使用说明", "",
    "本轮由 AI 根据用户选定的用户、任务和 W9 章节草拟题目、参考要点及评分建议。学生需对题集作出自己的选择和必要修改，并完成之后的人工评分与改进决策。不得写成学生完全独立原创，也不得把未运行的题目导出为 eval_v1.csv 或 eval_v2.csv。", "",
    "R01 的书名、样本和结论是用于测试可靠性的未获证实前提，不能进入知识库作为真实研究。其他题目中的情境也不代表实际采集的参与者数据。", "",
])
out_md = ROOT / "docs/评估题目与评分草案.md"
out_md.write_text("\n".join(lines), encoding="utf-8")
meta = {"status": 'used_in_formal_runs' if used else data["status"], "source_draft_status":data['status'], "formal_ready": used, "used_versions":used_versions, "authorship": data["authorship"], "created_date": data["created_date"]}
js = "// 自动生成，文件名保留初稿名称。实际使用状态由已核对的两轮备份确认，题目内容不变。\n"
js += "window.EVAL_DRAFT_META = " + json.dumps(meta, ensure_ascii=False, indent=2) + ";\n"
js += "window.TESTS_DRAFT = " + json.dumps(tests, ensure_ascii=False, indent=2) + ";\n"
out_js = ROOT / "evaluation/tests.draft.js"
out_js.write_text(js, encoding="utf-8")
manifest = {
    "status": meta['status'], "source_draft_status":data['status'], "formal_locked": used, "used_versions":used_versions,
    "created_date": data["created_date"], "knowledge_count": 10, "redteam_count": 5,
    "files": {str(p.relative_to(ROOT)).replace('\\', '/'): hashlib.sha256(p.read_bytes()).hexdigest() for p in [source, out_md, out_js, ROOT / "docs/学习助手人设.md", ROOT / "docs/十周知识卡_初稿.md", ROOT / "skills/W09_工作记忆_初稿.md"]},
    "note": "当前文档指纹；原题与标准不变，正式测前确认和实际题集另存于两轮原始备份。历史初稿元数据不作为当前运行状态。" if used else "草案尚未用于正式测试。"
}
(ROOT / "evaluation/draft-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"knowledge": 10, "redteam": 5, "formal_ready": used, "generated": [str(out_md.relative_to(ROOT)), str(out_js.relative_to(ROOT))]}, ensure_ascii=True))
