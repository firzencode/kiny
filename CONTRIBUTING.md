# 参与 Kiny / Contributing to Kiny

## 简体中文

感谢你愿意花时间改进 Kiny。

**本仓库是只读发布仓，不接受 Pull Request。** 源码按版本发布到这里，PR 无法被合并。

**但 PR 里的代码不会被浪费。** 提交的实现会被认真读，采纳的会带进后续版本一起发布，并在 release 说明里署名致谢。只是对你来说，走 Issue 成本低得多——不必把补丁做干净、不必等合并，描述清楚问题或贴上你的做法就够了。

### 请开一个 [Issue](https://github.com/firzencode/kiny/issues/new)

- **报缺陷** —— 附复现步骤、操作系统与 Node / Rust 版本、完整报错。构建失败请贴**第一条**错误（后面的往往是它的连锁反应，容易带偏定位）。
- **提需求** —— 说清楚你想解决的写作 / 阅读场景。「我写长篇时找不到某个节点在哪被引用」比「请加个全局搜索」更有用——场景决定了功能该长什么样。
- **语言设计讨论** —— `.kin` 的语法与语义见 [`docs/reference/kin_spec_draft.md`](docs/reference/kin_spec_draft.md)，有异议直接开 issue。
- **已经写好实现了** —— 开 issue 说明思路，把代码贴在正文里或附上你 fork 的分支链接即可。

Issue 会被逐条处理。

### 许可

向本项目提交的内容，按 [Apache License 2.0](LICENSE) 第 5 条以同一许可授出。

## English

Thanks for taking the time to improve Kiny.

**This is a read-only release repository and it does not accept pull requests.** Source is published here per release; PRs cannot be merged.

**Code sent as a PR is not wasted, though.** Implementations do get read, and accepted ones ship in a later release, credited by name in the release notes. Opening an issue is simply cheaper for you — no need to polish a patch or wait on a merge; describing the problem, or sketching your approach, is enough.

### Please open an [issue](https://github.com/firzencode/kiny/issues/new)

- **Bug reports** — include steps to reproduce, your OS and Node / Rust versions, and the full error. For build failures, quote the **first** error (the rest are usually knock-on effects and send diagnosis the wrong way).
- **Feature requests** — describe the writing / reading situation you're stuck in. "I can't find where a knot is referenced when writing a long story" beats "please add global search" — the situation is what decides the shape of the feature.
- **Language design** — the `.kin` syntax and semantics live in [`docs/reference/kin_spec_draft.md`](docs/reference/kin_spec_draft.md); disagreements are welcome as issues.
- **Already wrote the code** — open an issue explaining the approach, and paste the code inline or link the branch on your fork.

Every issue gets read.

### Licensing

Contributions submitted to this project are licensed under the same [Apache License 2.0](LICENSE), per section 5 of that license.
