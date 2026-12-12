# 沙丘扑翼机

[English](README.md) · [构建指南](docs/building.md) · [项目架构](docs/architecture.md) · [影片与声音](docs/building.md#render-the-film)

驾驶八翼扑翼机，从双月下的起降坪出发，穿越峡谷里的十二道航门。也可以先看一段飞行演示，在收翼俯冲的瞬间接手驾驶。

![扑翼机掠过沙丘，身后隆起了一道沙脊](docs/images/flight.jpg)

**单文件离线游戏** · **120 Hz 飞行模拟** · **19 个镜头** · **原创合成配乐**

## 从源码生成游戏

仓库保留源码、三张剧照和机位选择器的小图。首次构建时，Blender 会在本地生成扑翼机模型。成品 HTML、网格和影片均由源码生成。

安装 **Blender 4.5 LTS、Node.js 24、pnpm 11 和 uv**。确保终端能找到 `blender` 命令，再执行下面三行。

```sh
git clone https://github.com/Aimer779/dune-ornithopter.git
cd dune-ornithopter
uv run --python 3.13 --with-requirements src/requirements.txt build.py
```

如果 Blender 没有加入 PATH，在最后一行末尾加上 `--blender "你的 Blender 可执行文件完整路径"`。第一次构建可能需要下载依赖。

完成后用支持 WebGL 2 的桌面浏览器打开根目录的 **`Ornithopter.html`**。游戏可以离线运行，分享时只需复制这一个文件。

## 先看俯冲

按 **Esc** 打开飞行菜单，选择「飞行演示」，点「俯冲特技」从第 32 秒的高空转向开始。第 36 秒收翼，第 40.5 秒切入驾驶舱，第 42.5 秒展翼拉平。点击「接管驾驶」，飞机会保留当前姿态和速度。俯冲中接手会自动进入拉平阶段。

| 收翼下扎 | 座舱俯冲 |
| --- | --- |
| ![扑翼机收起八翼、向沙丘俯冲](docs/images/dive.jpg) | ![驾驶舱仪表、双手和逼近的沙面](docs/images/cockpit.jpg) |

## 自己飞一趟

按住 **空格** 爬升到约 150 米，松开后按 **K** 定速前进。速度和离地高度足够时，按住 **R** 俯冲，松开拉平。接近地面时飞控会辅助拉起。

| 默认按键 | 操作 |
| --- | --- |
| 空格 · Z | 起飞或爬升 · 下降 |
| W · S | 加速 · 刹停或倒飞 |
| A · D / Q · E | 侧移 / 转向 |
| K · X · N | 定速 · 悬停 · 返航 |
| R | 按住俯冲，松开拉平 |
| C · 1 至 5 | 切换视角 · 直达机位 |
| V · U | 声音开关 · 隐藏界面 |
| P · Esc · ? | 暂停 · 飞行菜单 · 操作指南 |

## 从哪里读代码

- [程序化建模](src/create.py) 生成机身、翼根、驾驶舱和滑橇。[网格打包](src/flight_asset.py) 构建两档模型精度。
- [飞行模拟](src/viewer/flight.js) 按 120 Hz 推进。[翼片渲染](src/viewer/wings.js) 在 GPU 上采样翼片扫过的轨迹，保留快速振翅时的机械细节。
- [沙漠场景](src/viewer/terrain.js) 与飞行逻辑共用地形高度数据。[飞行演示](src/viewer/demo.js) 沿同一航线两次经过香料采集机，沙浪和远处的运输浮舟都跟着演示时钟变化。
- [影片渲染](src/viewer/cinema.js) 使用同一套三维场景，每帧采样 24 次，可输出 65 秒的 4K 60 帧影片《双月之下》。[配乐](src/show_music.py) 和[机械与环境音效](src/show_mix.py) 通过 NumPy 和 SciPy 合成。

这是受《沙丘》启发的非官方爱好者项目。飞行模型用于互动和视觉演示，未作工程验证。依赖声明见[第三方说明](THIRD_PARTY.md)。
