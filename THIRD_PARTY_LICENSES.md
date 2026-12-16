# 第三方组件与许可

| 路径 | 组件 | 版本 | 许可 |
|---|---|---|---|
| `vendor/ffmpeg/` | [FFmpeg、ffprobe 源码和构建说明](vendor/ffmpeg/README.md) | FFmpeg 8.1.4，Windows x64 和 macOS arm64 | [LGPL 2.1](vendor/ffmpeg/licenses/FFmpeg-LGPL-2.1.txt)，Windows 构建链接 zlib 1.4，见 [zlib 许可](vendor/ffmpeg/licenses/zlib.txt) |
| `vendor/unfake/` | [Unfake CLI 源码、锁文件和构建说明](vendor/unfake/README.md) | 1.4.0，Windows x64 和 macOS arm64 | Unfake [MIT](vendor/unfake/LICENSE)，链接的 imagequant 4.4.1 见[许可全文](vendor/unfake/imagequant-COPYRIGHT) |
| `.pi/vendor/resvg-wasm/` | [@resvg/resvg-wasm 源码](https://github.com/yisibl/resvg-js/tree/v2.6.2) | 2.6.2，原版 npm 包中的 `index.mjs`、`index_bg.wasm` 和 `index.d.ts`（改名为 `index.d.mts`） | [MPL-2.0](.pi/vendor/resvg-wasm/LICENSE) |
| `tools/api-probe/lib/ICSharpCode.Decompiler.dll` | [ICSharpCode.Decompiler](https://github.com/icsharpcode/ILSpy) | 11.1.0.9782 | MIT |
| `tools/api-probe/lib/System.Reflection.Metadata.dll` | [System.Reflection.Metadata](https://github.com/dotnet/runtime) | 9.0.0.0 | MIT |
| `tools/api-probe/lib/System.Collections.Immutable.dll` | [System.Collections.Immutable](https://github.com/dotnet/runtime) | 9.0.0.0 | MIT |
| `tools/pinyin-table.ps1` | 从游戏安装目录的 `PinYinConverterCore.dll` 提取字符首条拼音的生成脚本（该 DLL 是 `Microsoft.International.Converters.PinYinConverter` 的 .NET Core 移植，版本 1.0.2.0） | 生成自 Windows Steam 构建 `21475384`，SHA-256 `bf048b88e3735b01dabe606df07644cdbfaef42a13180eac82c2bf3276c5ef08` | DLL 内未声明许可；该包是 Microsoft Visual Studio International Pack 1.0 SR1 的移植，见 [NuGet 页面](https://www.nuget.org/packages/PinYinConverterCore/)。本仓不存生成的字符数据；脚本在各玩家的安装游戏上写本机文件 `~/.gamer-agent-pi/pinyin/table.txt`，供目录名核对，不入库、不上传。 |

ICSharpCode.Decompiler © 2011–2026 AlphaSierraPapa

System.Reflection.Metadata 和 System.Collections.Immutable © Microsoft Corporation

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
