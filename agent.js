// 读取当前知识构建；每轮评估另存实际提示词快照，已有 v1 不随更新变化。
window.buildSystem = function () { return window.AGENT_DATA.system; };
