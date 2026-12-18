# Agent Copilot

给加州住宅地产经纪团队用的 AI 助手。它读懂购房合同，把里面的条款变成一张**带依据、经人确认**的截止日时间线。

> **这是 Demo。** 人名、地址、合同全部虚构；没有真正的登录和权限保护，只在本机运行。**不要放入真实客户的邮件或合同。**

## 解决什么问题

一笔交易签约后有十来个截止日：定金、卖方披露、各项 contingency、看房、成交。它们散落在合同条款里，写法是"接受后 17 天内"，要自己换算，补充协议还会改。客户一多，很容易漏，而漏掉一个就可能有法律和金钱后果。

产品背景和后续计划见 [PRD](PRD.md)、[系统设计](SYSTEM_DESIGN.md)、[执行计划](EXECUTION_PLAN.md)。

## 怎么用

### 1. 首页：今天要注意什么

列出我负责或协作的交易里，已逾期和未来 7 天内的截止日；还没有时间线的交易会提示上传合同。

![首页，上传合同之前](docs/screenshots/1-today-before.jpg)

### 2. 上传合同，逐项核对

左边是合同原文，右边是 AI 找到的每一项。每项都写明：

- **日期怎么算的**，例如"12 月 7 日（接受日）+ 3 个工作日"
- **原文依据和页码**，点页码，左边跳到那一页
- 引用的原文如果在文件里找不到，会标出 "Quote not verified"

每一项都要确认、修改或去掉。全部处理完，"Add to timeline" 才能点。

![核对合同](docs/screenshots/2-review-contract.jpg)

### 3. 时间线

确认过的日期进入交易时间线，3 天内到期和逾期的标红。可以标记完成、改日期、手动添加。

![交易时间线](docs/screenshots/3-deal-timeline.jpg)

### 4. 补充协议改了什么，一眼看到

上传补充协议后，只列出有变化的项和原来的值。成交日提前一天，按成交日倒推的最后看房日也会重新计算，同样要人确认后才生效。

![核对补充协议](docs/screenshots/4-review-addendum.jpg)

### 5. 首页自动更新

新的截止日出现在首页，最急的排在最前。

![首页，上传合同之后](docs/screenshots/5-today-after.jpg)

### 6. 全队看同一份清单

![所有交易](docs/screenshots/6-deals.jpg)

### 7. 手机也能用

<img src="docs/screenshots/7-mobile.jpg" alt="手机上的首页" width="300">

## 三条设计原则

1. **AI 负责读，代码负责算，人负责确认。** AI 只报告条款原文，例如"接受后 17 天"；日期由有测试的代码计算。
2. **没有人确认的日期不生效。** 这条由数据库和代码共同保证，不只是界面提示。
3. **宁可说不知道，也不猜。** 找不到接受日，相关截止日就留空，等人填写。

## 运行

需要 Node.js 24 和一个 OpenAI API key。

```bash
npm install
```

在这个目录新建 `.env.local`，写一行 `OPENAI_API_KEY=你的key`。这个文件已被 git 忽略，不要提交。

```bash
npm run dev
```

打开 http://localhost:3000，按 Ctrl+C 停止。数据存在 `.data/`，点右上角 "Reset demo" 恢复初始状态。

**试用步骤**

1. 首页点 **Upload contract**，选 `demo-contracts/1842-alder-purchase-agreement.pdf`
2. 逐项 **Confirm**，再点 **Add to timeline**
3. 在交易页点 **Upload addendum**，选 `demo-contracts/1842-alder-addendum-1.pdf`
4. 右上角切换到 Kevin Lee，上传 `demo-contracts/2210-mariposa-purchase-agreement.pdf`。这份写法不同，还放弃了 appraisal contingency

## 测试与评测

| 命令 | 检查什么 | 结果（2026-12-17） |
|---|---|---|
| `npm test` | 日期规则、未确认不生效等 14 项，不联网 | 全部通过 |
| `npm run eval:contracts` | 真实模型读 3 份合同，与标准答案比对，会产生少量费用 | 修复后连续 5 次全对 |
| `npm run dev:fake-ai` | 用预设答案代替 AI，在 3100 端口测试流程 | — |

**评测发现并修复的一个问题**：最初 3 次评测里有 2 次，模型把补充协议的签字日当成整份合同的接受日，5 个截止日因此全部算晚。现在代码规定补充协议不能改接受日，并有测试防止复发。

这 3 份合同是我们自己写的，排版清晰。结果只说明方向可行，**不代表读真实合同的准确率**。

## 技术

TypeScript、Next.js、内嵌 Postgres（PGlite，无需安装数据库）、OpenAI Responses API。

| 位置 | 内容 |
|---|---|
| `src/lib/ai.ts` | 调用模型；模型名和提示词只在这里 |
| `src/lib/dates.ts` | 日期计算 |
| `src/lib/documents.ts` | 待确认项、确认、写入时间线 |
| `src/app/`、`src/components/` | 页面和接口 |
| `db/schema.sql` | 数据表 |
| `demo-contracts/` | 虚构合同和标准答案 |

## 已知限制

- 日期规则是假设，用于真实交易前**必须由持牌人确认**：接受日次日算第 1 天；截止日遇周末不顺延；工作日排除联邦假日。
- 还没有做：邮件收件箱与回复草稿、客户进度更新、团队视图与交接、推送提醒，以及真实的 Google、HubSpot 接入。
- 合同 PDF 会发送给 OpenAI 处理。
