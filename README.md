# Flight Console

COMP7507 的桌面航空看板。沿着一家航司，可以从每日运营查到季度财务和原始披露；沿着一次事件，可以从异常时段查到受影响的机场和有向航线，再按需要补看整月客流。

**[给队友：怎么走两条路线、每页要留什么、五个人怎么接](STORY_REVIEW.md)**

第一次看建议先读 9E → Delta 和 Beryl → Houston 两个例子。做 01 的同学带着一个观测日进 04；做 06 的同学带着一个事件窗口进 02。每人从 main 建自己的分支，改完随 PR 附一张桌面图，并说明下一位能从哪里接上。

## 在自己的电脑上看

**[下载完整运行包（代码、数据、离线地图和披露预览）](https://github.com/lio-snp/comp7507-flight-console/releases/download/v1.0.0/Flight-Console-complete.zip)** · [Release 说明](https://github.com/lio-snp/comp7507-flight-console/releases/tag/v1.0.0)

macOS / Linux 解压后进入 `Flight-Console`，运行 `./start.sh`，再打开 <http://127.0.0.1:8067/>。首次安装依赖可能需要联网。

本仓库的源码可直接克隆。若要在源码目录单独运行，需要放入下列配套资料。

| 本地位置 | 用途 |
|---|---|
| `data/tableau.sqlite` | 七页使用的只读聚合数据 |
| `data/world-110m.json.gz`、`assets/census-map.png` | 离线地球和平面地图 |
| `assets/filings/` | 披露摘录、本地原页、财务预览及其索引 |
| `data/tableau-source.json`、`data/disclosure-copies.json`、`data/report-source-provenance.json` | 数据核验计数、原件来源和对账记录 |

已有配套资料的组员把目录放到上述位置，然后在仓库根目录运行 `./start.sh`（macOS/Linux，Python 3.11+），浏览器打开 <http://127.0.0.1:8067/>。Windows 用户可在虚拟环境中运行 `python -m pip install -r requirements.txt`，再运行 `python app.py`。

用安装了项目依赖的 Python 执行 `python test_pilot.py` 复核口径。桌面浏览器测试位于 [tools/browser_acceptance.cjs](tools/browser_acceptance.cjs)，覆盖航线锁定、月度范围、同业点图和披露定位。前端使用的第三方字体及 D3 许可分别随 [assets/fonts](assets/fonts/) 和 [vendor](vendor/) 提供。
