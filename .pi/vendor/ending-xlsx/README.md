# 结局校验的工作簿读取依赖

`reader.cjs` 从 `yauzl` 3.4.0（含 `pend` 1.2.0）和 `sax` 1.6.0 打包。各组件的原许可随文件保留。

- `yauzl` 3.4.0，[MIT](LICENSE-yauzl)
- `pend` 1.2.0，[MIT](LICENSE-pend)
- `sax` 1.6.0，[BlueOak-1.0.0](LICENSE-sax.md)

从已安装以上版本的 `pi-desktop` 开发仓库根目录执行以下命令可用 `esbuild` 0.27.7 重建。将输出路径换成当前仓库的路径。运行校验器时无需安装这些依赖。

```sh
echo 'module.exports = { openZip: require("yauzl").openPromise, parseXml: require("sax").parser };' |
  node node_modules/esbuild/bin/esbuild --bundle --platform=node --format=cjs --legal-comments=none --sourcefile=reader-entry.cjs --outfile=../depersonalization-mod-repo/.pi/vendor/ending-xlsx/reader.cjs
```
