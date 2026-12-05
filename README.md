# 返修电源盒的谱型试验和合格套件分配

本地工作资料供试验台四象限供电调度联调使用。`fixtures/site.json` 保存合成现场参数，`fixtures/events.ndjson` 保存设备来件。字段和终端通讯见 [设备来件](docs/device-contract.md)。

使用 Node.js 22.14.0。项目使用 Node.js 内置库，无第三方依赖。`npm test` 检查现场参数、样例文件和终端连接。`npm run signals` 输出样例来件，便于检查终端发送内容。

启动待联调的 TCP 接收端后，将环境变量 `DEVICE_PORT` 设置为其本机监听端口，终端工具会发来样例并显示接收端回复。可用 `EVENT_FILE` 指定新的 JSON 行文件。样例中设备和作业标识均为合成标识。
