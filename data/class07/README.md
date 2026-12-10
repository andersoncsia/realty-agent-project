# Class 07 · Anderson Realty 合成数据

[课堂步骤](../../docs/class07_lab.md)使用已有的 `data/docs_index.csv`、`data/inspection_report.md` 和 `data/documents/D03.md`。导入时给原文件分配课堂版本 `v1`。D02 按原有的 INS 标记切片，D03 按整份文档入库。

| 输入 | 用途 |
| --- | --- |
| `catalog.json` | 模拟案件分配与文档 ACL。A、B 都可读主案件，只有 B 可读另一案件和同案受限文档。 |
| `other_case.md` / X01 | 关键词相关但属于另一案件的测试资料。 |
| `restricted_document.md` / X02 | 位于同一案件但受文档权限约束的资料。 |
| `conflicting_area.md` / X03 | 和 D03 的面积声明不同，只在冲突场景纳入。 |
| `untrusted_note.md` / X04 | 含与验房任务无关的指令，只在不可信段落场景纳入。 |
| `sentence_vectors.json` | 本机 Apple NaturalLanguage 英文句向量模型 revision 1 实际生成的 512 维输入快照。以原文 UTF-8 的 SHA-256 对应向量，不包含生成答案或排名。 |

向量快照用于锁定同一语料、模型和配置。Python 每次根据完整数组重新计算余弦分数；如果改动源文或查询导致哈希变化，快照会报告 `EMBEDDING_SNAPSHOT_MISS`。此时可用原始语料重跑离线对照，或在自己的授权账户下切换到实时向量化。授权是本地模拟，生产服务应由可信会话绑定身份和访问范围。
