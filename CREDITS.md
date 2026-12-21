# 声音来源与许可

坐香历的声音分两种：**WebAudio 合成**（雨、松风、单滴、引磬、磬）与**合法授权的实录**（林鸟、溪、草虫）。图片仍是零资产。

实录只收 CC0 与 CC-BY 两种许可（不收 SA、NC、ND），文件都经过裁切、交叉淡化成无缝循环、响度归一、转码为 48 kHz 立体声 OGG Vorbis；每一项的改动见下表。播放时每 18–40 秒换一个错开相位的实例、3 秒交叉淡化（`swapLayer`），录得再短也听不出循环。

| 用在哪 | 仓库里的文件 | 原名 | 作者 | 来源 | 许可 | 改动 |
|---|---|---|---|---|---|---|
| 山声「林鸟」与晨（5–8 时）歇时的鸟 | `src/assets/sound/birds.ogg` | birds-isaiah658.ogg（Ambient Bird Sounds） | isaiah658 | <https://opengameart.org/content/ambient-bird-sounds> | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | 首尾 2 秒交叉淡化裁成无缝循环；+0.8 dB；转 48 kHz 立体声 OGG |
| 山声「溪」与昼（8–16 时）歇时的溪 | `src/assets/sound/stream.ogg` | stream1.ogg（Stream Sounds） | kurt | <https://opengameart.org/content/stream-sounds> | [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/) | 首尾 2 秒交叉淡化裁成无缝循环；+5.5 dB；转 48 kHz 立体声 OGG |
| 山声「草虫」与夜（19–5 时）歇时的虫 | `src/assets/sound/crickets.ogg` | crickets_1.mp3（Crickets Ambient Noise - loopable） | Wolfgang_ | <https://opengameart.org/content/crickets-ambient-noise-loopable> | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | 首尾 1.5 秒交叉淡化裁成无缝循环；+3.8 dB；重采样 48 kHz 立体声 OGG |

合成的声音（雨、风、单滴、引磬、磬）没有外部来源，全在 `src/features/timer/rainSound.ts` 里用 WebAudio 现做。
