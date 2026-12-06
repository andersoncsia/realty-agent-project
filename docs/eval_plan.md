# 验收计划

填写至少 8 个用例，覆盖核心成功路径、异常输入和权限或数据边界。先看 [Broker 审批从契约到 Eval](broker_approval_eval.md)，把承诺转成响应、状态和写入断言。再完成 [INS-03 判分练习](eval_worked_example.md)，区分结构检查与证据判定。

确定性规则用代码断言，语义按明确的规则和原文评判。对 Agent 记录关键工具 Trace，并核对实际业务结果。发布前用同一批离线用例比较版本，重复运行关键用例。上线后可抽样复核真实运行，把典型失败加入后续回归。

| 用例 | 前置状态、输入与操作 | 预期结果 | 判定方法 | 失败后怎么处理 |
| --- | --- | --- | --- | --- |
| | | | | |

## 执行记录

执行后记录运行日期、数据、模型和 Prompt 版本。未运行的用例标为「待执行」。

| 用例 | 实际输出或状态 | 判定 | 证据 | 修正与复验 |
| --- | --- | --- | --- | --- |
| | | 待执行 | | |

汇总通过数／已执行数，另列待执行数和关键失败。若发生越权审批，记录阻断发布。修正后用同一批输入重跑。

延伸阅读可从 [Anthropic 的 Agent Eval 指南](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) 和 [OpenAI 的 Eval 最佳实践](https://developers.openai.com/api/docs/guides/evaluation-best-practices?api-mode=responses) 开始。
