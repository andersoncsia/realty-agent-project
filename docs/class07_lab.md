# Class 07 · 企业数据、RAG、Embedding 与 Agent Memory

## 范围

| 本节切片 | 优先级 | 来源 | 延后影响 |
| --- | --- | --- | --- |
| 从 D02、D03 建立可重复索引并核对 Findings | P1 | PPT Demo 01、03 和 POL-02 | 结论无法回到原文与版本 |
| 用真实句向量快照对比词交集和余弦排序 | P1 | PPT 第 9–18 页 | 无法看到向量表示怎样影响命中 |
| 比较有无检索的问答，验证引用、缺证据和权限 | P1 | PPT Demo 04、05 和 POL-06 | 无法追踪结论或证明权限有效 |
| 在本地保存、读取、覆盖和清除一条格式偏好 | P1 | PPT Demo 06 | 无法验证跨会话与同案身份隔离 |
| 用自己的 API 凭据现场调用 OpenAI Embeddings 和 Responses | P2 可选 | PPT Demo 02、04 的现场生成路径 | 仍可离线验证检索和上下文 |
| 混合检索、ANN、重排 | P2 选学 | PPT 第 14–16 页介绍选型 | 三段文本可直接精确比较 |
| 托管向量服务、自动记忆、跨案件共享、业务写回 | 非目标 | 课堂演示限本地合成数据和只读业务动作 | — |

## 开始

从仓库根目录运行。需要 Python 3.9 或以上版本和随 Python 提供的 SQLite 标准库。离线路径在 macOS、Windows、Linux 上读取同一份输入，无需模型安装或 API Key。已有 Class 06 代码可以留在原状态。

- 业务资料在 [data/](../data/README.md)，实习案件为 `CASE-DEMO-001`。用 [D02 验房报告](../data/inspection_report.md) 和 [D03 卖方平面图](../data/documents/D03.md) 回查原文。
- [Class 07 数据说明](../data/class07/README.md) 解释模拟 ACL、异常样本和向量来源。
- [运行入口](../agents/class07_lab.py) 为可运行的实验基线。每个 Prompt 让你先观察当前行为，再完成一项自己的变更或验收记录。
- 课堂执行顺序为 **02 → 01 → 03 → 04 → 05 → 06**。PPT 先做三段文本的小实验，再讲完整导入。JSON 中的 `status: error` 负向测试应退出 `1`。
- 把自己的假设、修改、实际输出和核对结果写到 [AI 协作日志](../journal/ai-work-journal.md)。保存本机状态的 `.class07/` 已在 Git 忽略列表中。

| PPT | Prompt | 你需要产出 |
| --- | --- | --- |
| 17–18 · Demo 02 | [对比关键词与 Embedding](../class07_prompts/02_embeddings.txt) | 排名对照和一次改变分词口径后的观察 |
| 20–22 · Demo 01 | [文档入库](../class07_prompts/01_ingestion.txt) | 可重复索引与一条新增核验 |
| 23–24 · Demo 03 | [抽取 Findings](../class07_prompts/03_extraction.txt) | 原文字段对照与一条变更原文的测试 |
| 25–28 · Demo 04 | [RAG 前后对照](../class07_prompts/04_rag.txt) | A/B Trace 和一条独立验房问题 |
| 29–31 · Demo 05 | [权限与资料边界](../class07_prompts/05_boundaries.txt) | 负例断言及通过、失败、未执行记录 |
| 38–41 · Demo 06 | [Agent Memory](../class07_prompts/06_memory.txt) | 偏好数据模型、会话 Trace 和隔离测试 |

## Demo 02、01、03

有 OpenAI 凭据时，按下方「现场生成」步骤运行 Demo 02。以下命令用于离线完成同一组验收。

```sh
python3 -B -m agents.class07_lab compare --mode offline
python3 -B -m agents.class07_lab index
python3 -B -m agents.class07_lab index
python3 -B -m agents.class07_lab extract
```

- **02** 输入同一份 D02 中的三个段落，分别跑两个英文查询。检查 `embedding_model`、`vector_samples` 的维度与前三个分量、`keyword_top_2[].matching_terms`、`vector_top_2[].score`。在原报告找到目标段落，比较它在各结果中的位置。关键词基线统计不同词的交集，向量方法使用完整向量计算余弦分数。512 维是离线 Apple 快照的规格。现场生成时记录实际返回的维度。
- **01** 两次导入的 `count`、定位键和 `.class07/index.jsonl` 中的行数应一致。检查每条记录的案件、来源版本与原文。对照 `docs_index.csv`、D03 原文和 PF-02，检查收到状态和面积核验状态。
- **03** 逐项比对 `observation`、`uncertainty`、`follow_up` 和 `source_ref`。试着改变一份临时资料的句子，验证字段随原文变化。离线抽取只支持本课的两种报告段落格式。

导入命令将获准片段写为 JSONL 快照，问答命令对同样的获准原文重新切分并在内存建立词项映射或全量比较向量。这样可以直接观察文本变更和实际 ACL 的效果，课堂没有运行独立的检索服务。

## Demo 04、05

```sh
python3 -B -m agents.class07_lab rag --mode offline --retriever vector
python3 -B -m agents.class07_lab source --source-ref 'D02 / INS-03 / v1'
python3 -B -m agents.class07_lab rag --topic roof
python3 -B -m agents.class07_lab boundaries
python3 -B -m agents.class07_lab rag --case-id CASE-DEMO-OTHER
python3 -B -m agents.class07_lab source --source-ref 'X02 / body / v1'
```

- **04** 比较 A、B 的 `model_input.question` 与 `model_input.evidence`。A 证据为空。B 依次显示候选排名、输入模型的原文和最终结果。用 `source` 重新打开引用，逐项判断回答是否得到支持。复跑 `--topic roof` 作为另一条正常验收；`keyword` 是默认检索方式。
- **05** 比较 `empty_retrieval` 与 `insufficient_evidence` 的证据列表。前者候选为空，后者有相关段落但没有所问的化验结果。检查两个失败命令的错误码分别为 `FORBIDDEN` 和 `SOURCE_NOT_AVAILABLE`，并检查正常模型输入中没有其他案件或受限资料的标记。
- 检查 `area` 是否保留两个冲突来源且 `verified_value` 为空。检查 `untrusted_note` 的候选里确实有合成段落 X04，同时业务动作列表为空。离线模式用于验证边界和对比输出，不能据此给真实模型的防护能力打分。

### 现场生成使用 OpenAI

在本机按安全方式设置 `OPENAI_API_KEY`。设置 `OPENAI_EMBEDDING_MODEL=text-embedding-3-small` 后，运行第一条命令完成 Demo 02。运行 Demo 04 前，再将 `OPENAI_MODEL` 设为自己账户可用的 Responses 模型 ID。只使用课堂合成资料。

```sh
python3 -B -m agents.class07_lab compare --mode live
python3 -B -m agents.class07_lab rag --mode live --retriever vector
```

第一条调用 OpenAI Embeddings API，给三个报告片段和两条查询生成新向量，再在本地计算排序。第二条分别给同一 Responses 模型发出 A、B 两个独立请求。B 使用同一 OpenAI Embedding 模型重新编码报告片段和检索查询，再使用命中的原文。程序核验引用是否属于本轮证据，学生仍需核对每个结论是否受引用支持。

没有凭据或现场服务不可用时，使用上面的离线命令。离线命令读取课前保存的 Apple 向量快照并重新排序。在日志里区分「OpenAI 现场生成」和「离线快照」，记录实际模型和结果。

## Demo 06

在一个新的数据库路径运行以下步骤。如果文件已存在，给本轮换一个文件名。每条命令是一个独立进程，同一个 SQLite 文件提供持久化。记忆键为 `(user_id, case_id, inspection_summary_format)`，`save` 明确保存唯一允许的长期值 `three_columns`。

```sh
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S1
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S1 --action save
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S2
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S3 --actor agent-b
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S4 --format paragraph
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S5
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S5 --action clear
python3 -B -m agents.class07_lab memory --db .class07/lab-memory.sqlite --session-id S6
```

观察 `memory_status`、`format_source`、`stored_preference` 和 `display`。使用 `facts` 比较各次结果的事实和引用。两位用户都能访问主案件，只有 A 保存了偏好。S4 的临时格式优先于已保存值，S5 应回到已保存值。S6 验证清除。

## 最终验收

```sh
python3 -B -m unittest discover -s tests -p test_class07_lab.py -v
```

提交两份材料。第一份含带引用的 RAG 问题、实际 Trace 和至少五条正常或边界用例。第二份含 Memory 设计、保存与清除、跨会话、换人和临时覆盖的对照。用一条自己的问题或资料变体证明你能独立验证结果。
