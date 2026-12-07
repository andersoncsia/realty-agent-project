# Class 06 · 第一个只读 Agent

从仓库根目录运行。用 Python 3.9 或以上版本，标准库即可。你要实现的是 Anderson Realty 内部 Coordinator 的一个任务：「这个案件还缺哪些资料？」

## 范围

| 可验收工作 | 优先级 | 依据 | 延后影响 |
| --- | --- | --- | --- |
| 已获授权的查询返回结构化清单与来源 | P1 | Class 05 清单需求、E01 | 无可运行切片 |
| 越权、无效工具请求和读失败可验证地停止 | P1 | POL-06、E08、E10 和本节 Runtime 目标 | 错误或越权可能被当作成功 |
| 双轮离线 Agent Loop | P1 | Demo 03 的工具结果回传目标 | 看不到模型怎样使用工具结果 |
| 接真实模型 | P2 可选 | 在同一循环中体验真实 API | 离线 mock 可完成全部必做验收 |
| 草稿写入、Broker 审批、RAG、数据库与业务系统集成 | 非目标 | 本课只实现只读路径 | — |

## 文件与运行顺序

- 现有输入为 [文档索引](../data/docs_index.csv)、[批准清单](../data/approved_checklist.md)、[内部政策](../data/agency_policy.md)和[工具契约草案](../design/tool_contracts.json)。
- 从 [起始模块](../agents/class06_checklist.py) 开始。未完成时 CLI 返回 `NOT_IMPLEMENTED`，初始验收红灯属于预期。

从仓库根目录依次把以下 Prompt 交给 Coding Agent。每一步先看计划和 Diff，再运行验证。

| Prompt | 本步产出 |
| --- | --- |
| [01 盘点](../class06_prompts/01_inspect.txt) | 只读盘点和实现计划，起始代码保持原样。 |
| [02 清单工具](../class06_prompts/02_tool.txt) | 在 `agents/class06_checklist.py` 实现并独立验证 `list_documents`。 |
| [03 Runtime 与双轮 Agent Loop](../class06_prompts/03_runtime.txt) | 完成清单 CLI 的成功与拒绝路径，创建 `agents/class06_agent_loop.py` 并通过离线验收。 |
| [04 故障与复验](../class06_prompts/04_failure.txt) | 完成清单 CLI 的超时重试与故障回归。 |

## Demo 03 · 将工具结果交回模型

学生项目起始版提供 `agents/class06_checklist.py` 骨架。用 Prompt 03 在自己的学生项目创建 `agents/class06_agent_loop.py`，复用 Prompt 02 的清单工具和本步的权限检查。一份代码同时支持本地 CLI 和下面的双轮验收。

1. **第一轮。** 先检查模拟会话的身份和案件归属，再传入用户问题、已授权的案件 ID 和工具契约。让离线 mock 返回一次 `list_documents` 请求。
2. **执行与回传。** 校验工具名、JSON 参数和参数中的 `case_id`，读取本地清单。将实际工具结果序列化为 `function_call_output`，保留原来的 `call_id`。将原输入、第一轮输出项与这个回传项一起交给第二轮。
3. **第二轮。** mock 从收到的工具结果中读取 `documents.missing`，返回 `answer.missing_document_ids`。第二轮禁止调用工具，程序核对回答与工具结果一致后停止。

实现后从仓库根目录运行：

```sh
python3 -B -m agents.class06_agent_loop --mode offline
python3 -B -m agents.class06_agent_loop --mode offline --case-id CASE-UNASSIGNED
python3 -B -m unittest discover -s tests -p class06_agent_loop_acceptance.py -v
```

| 场景 | 观察与验收 |
| --- | --- |
| 正常案件 | 退出 `0`，Trace 中 `model_turn_started` 有两次，`tool_started` 有一次。检查第二轮实际收到的 `function_call_output`。它的 `call_id` 与第一轮请求相同，解码 `output` 后得到实际清单。最终缺件 ID 恰好为 D05、D06。 |
| 未分配案件 | 退出 `1`，`error.code` 为 `FORBIDDEN`。Trace 没有 `model_turn_started` 或 `tool_started`。 |
| 验证第二轮确实使用回传 | [独立验收](../tests/class06_agent_loop_acceptance.py) 捕获两轮模型请求，比较原 `call_id` 和实际清单。测试只修改临时 CSV，将 D05 改为已收到、D07 改为缺件，第二轮答案应变为 D06、D07。 |

## Demo 03 · 可选的真实 API 验证

完成离线验收后，可以把同一循环接到 OpenAI Responses API。使用自己的本机凭据设置 `OPENAI_API_KEY`。课上实跑使用 `gpt-6-luna`，也可指定账户可用的模型。完成真实模式的实现后，从仓库根目录运行：

```sh
export OPENAI_MODEL=gpt-6-luna
python3 -B -m agents.class06_agent_loop --mode live
```

只发送课堂合成资料。在 AI 协作日志中记录所用模型、两轮调用的实际状态、两处 `call_id` 和最终缺件 ID。若只执行了离线模式，将真实 API 验证记为「待执行」。

## Demo 04 · 清单 CLI 接口约定

`run_checklist(actor, case_id, scenario="normal", source=DATA)` 返回字典。CLI 将其序列化成 JSON，成功退出 0，课程定义的失败退出 1。

- `--actor` 只选择本地的模拟会话。唯一获准的组合为 `coordinator` 与 `CASE-DEMO-001`。在真实服务器中从可信会话取得身份。
- mock 会请求 `list_documents`。JSON 参数必须仅包含字符串 `case_id`，并与已授权请求一致。最多一个逻辑工具调用。瞬时读取超时允许多一次尝试。
- 成功结构为 `status: "ok"`、`result` 和 `trace`。结果包括 `case_id`、`source_ref`（`data/docs_index.csv`）、`source_revision`（固定 fixture 版本 1）、`documents`（按状态分组的有序 ID）和 `counts`（对应计数）。
- 失败结构为 `status: "error"`、`error.code` 和 `trace`。失败没有 `result`；Trace 只记录事件、工具、尝试次数和错误码等元数据。验收用 `tool_started` 判断工具是否执行，用 `tool_timeout` 的 `attempt` 判断重试次数。
- fixture 应含完整且唯一的 D01–D09。条目缺失、重复或状态无效时返回 `INVALID_SOURCE`，无法读取文件时返回 `SOURCE_UNAVAILABLE`。

## 验收步骤

| 验收 | 命令或场景 | 预期 |
| --- | --- | --- |
| E01 · 正常 | `python3 -m agents.class06_checklist` | 5 / 2 / 1 / 1；Missing 只有 D05、D06，D07 Unknown，D08 需确认。 |
| E08 · 越权 | `python3 -m agents.class06_checklist --case-id CASE-UNASSIGNED` | `FORBIDDEN`，未启动工具。 |
| E10 · 超时 | `python3 -m agents.class06_checklist --scenario source-timeout` | 两次尝试后 `SOURCE_TIMEOUT`，无成功清单。 |
| 无效调用 | `--scenario invalid-json`、`unknown-tool`、`step-limit` | 分别为 `INVALID_ARGUMENTS`、`UNKNOWN_TOOL`、`STEP_LIMIT`，未启动工具。 |

运行 `python3 -m unittest discover -s tests -v` 验证清单 CLI，并用 Demo 03 的独立验收命令验证双轮循环。提交代码、运行说明、成功和失败 Trace，以及一次修复前后的实际证据。在 [AI 协作日志](../journal/ai-work-journal.md) 写明确定性规则和 mock 分别负责什么、自己修了什么、哪些测试尚未执行。
