# 第三方组件与许可

| 路径 | 组件 | 版本 | 许可 |
|---|---|---|---|
| `vendor/ffmpeg/` | [FFmpeg、ffprobe 源码和构建说明](vendor/ffmpeg/README.md) | FFmpeg 8.1.4，Windows x64 和 macOS arm64 | [LGPL 2.1](vendor/ffmpeg/licenses/FFmpeg-LGPL-2.1.txt)，Windows 构建链接 zlib 1.4，见 [zlib 许可](vendor/ffmpeg/licenses/zlib.txt) |
| `vendor/unfake/` | [Unfake CLI 源码、锁文件和构建说明](vendor/unfake/README.md) | 1.4.0，Windows x64 和 macOS arm64 | Unfake [MIT](vendor/unfake/LICENSE)，链接的 imagequant 4.4.1 见[许可全文](vendor/unfake/imagequant-COPYRIGHT) |
| `.pi/vendor/resvg-wasm/` | [@resvg/resvg-wasm 源码](https://github.com/yisibl/resvg-js/tree/v2.6.2) | 2.6.2，原版 npm 包中的 `index.mjs`、`index_bg.wasm` 和 `index.d.ts`（改名为 `index.d.mts`） | [MPL-2.0](.pi/vendor/resvg-wasm/LICENSE) |
| `tools/api-probe/ICSharpCode.Decompiler.dll` | [ICSharpCode.Decompiler](https://github.com/icsharpcode/ILSpy) | 11.1.0.9782 | MIT |
| `reference/pinyin.csv` | 从游戏拼音资源整理的汉字首读音，由 `scripts/build-pinyin.mjs` 生成 | Windows Steam 构建 `27670744` | 来源为游戏使用的 [PinYinConverterCore](https://www.nuget.org/packages/PinYinConverterCore/) 字典。仅记录汉字与首读音的对应关系，不含程序集和原始资源文件。原组件未声明许可。 |

ICSharpCode.Decompiler © 2011–2026 AlphaSierraPapa

Copyright (c) 2011-2025 AlphaSierraPapa for the ILSpy team
Copyright (c) .NET Foundation and Contributors

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
