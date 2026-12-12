# Worktree 操作备忘

## 现状

这不是两个项目，是**一个仓库的两个工作树**，共享同一个 `.git`。

| 目录 | 分支 | 角色 |
| --- | --- | --- |
| `ag-grid-demo`（本目录） | `master` | 基线版，tag `baseline/direct-ordergrid` 冻结 |
| `ag-grid-demo-grid-kit` | `refactor/grid-kit` | 演进版，日常开发在这里 |

两边起点同为 `833f7e6`。`ag-grid-demo-grid-kit/.git` 是文本文件，指向 `ag-grid-demo/.git/worktrees/grid-kit`。

## 日常规则

1. **开发只在演进目录做。** 基线目录当参考快照，要对照时 `git checkout baseline/direct-ordergrid`（detached HEAD），看完回到 `master`，不要在它上面改东西。
2. **提交和推送各管各的分支。** 在哪个目录就提交哪个分支，不用 stash、不用切分支。
3. **`git worktree remove`，禁止 `rm -rf`。** 直接删目录会留下 `.git/worktrees/` 悬挂记录，之后 add 同名路径会失败。
4. **两台机器不同时跑同一个 worktree。** 切换设备前先 commit（和单目录时一样）。

## 常用命令

```bash
# 查看所有工作树及分支
git -C <任一目录> worktree list

# 加回演进 worktree（目标路径必须不存在）
git -C ag-grid-demo worktree add ../ag-grid-demo-grid-kit refactor/grid-kit

# 移除演进 worktree
git -C ag-grid-demo worktree remove ../ag-grid-demo-grid-kit

# 基线对照
git -C ag-grid-demo checkout baseline/direct-ordergrid
git -C ag-grid-demo checkout master
```

## 双机切换

另一台机器 clone 下来只有 `master` 一个目录。还原第二套：

```bash
git -C ag-grid-demo fetch origin
git -C ag-grid-demo worktree add ../ag-grid-demo-grid-kit origin/refactor/grid-kit
```

加之前 `ag-grid-demo-grid-kit` 路径必须不存在，存在就先 `git worktree remove` 清理。

## WorkBuddy 工作区

主工作区继续指向 `ag-grid-demo`，**不要给两个目录都注册项目**——资料库和规则会分裂。需要改演进版时直接在 IDE / 终端切到那个目录。

## 收尾

对照完成、`docs/COMPARISON.md` 结论落定、演进版验收通过后：

1. 合并 `refactor/grid-kit` → `master`
2. 推送 `master`
3. `git worktree remove ../ag-grid-demo-grid-kit`
4. 删除本地和远端 `refactor/grid-kit` 分支
5. 基线 tag `baseline/direct-ordergrid` 建议保留做证据

worktree 是过渡手段，不是常态。
