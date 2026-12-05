# 设备来件

终端用 JSON 行发送。tray 给 module、position、boot、observedAt、present，表示模块在架、箱或试验位的位置；ambient 给 box、zone、lowC、highC、at，区间含端点；internal 给 module、lowC、highC、fixture、boot、at；fixture 给 bay、fixture、module、match、at；pulse 给 bay、module、token、ms、amp、volts、capacity，ms 以本次脉冲起点计，采集时间使用 at；custody 给 kit、module、place、seal、at。重贴探头后起一个新的 fixture。先前托盘的 tray 报文可在重连后补报。allowedHoldMs 指模块离开测得温区以后可接受的最长证据保留期。数据仅用于合成夹具和温区。

终端连接本机 TCP 接收端。每条来件采用 UTF-8 JSON，行末为 LF，外层字段为 kind 和 body。TCP 分块与消息边界独立，同一次连接可以传送多条来件。现场不同设备各自连接；示例文件合并记录了多个来件来源，文件行序表示记录顺序。现场配置取自 `fixtures/site.json`。合成数据不依赖外部服务。

阶段观测期间设备按 internalReportPeriodMs 保存温区观测，不能把两条相隔多轮的时间端点当成连续在区。

内部温度区间和阶段脉冲来自不同终端。内部探头的 seat 字段标记每次实物重装。机箱装盒柜以 tray 和 custody 实际回报实物去向。脉冲替身的接收记录不是已产生的可信检定结果。对比用的温区和保持时限由 site.json 给出。

pairingObservations 保存早班的实测提要，支持核对候选数值差异。每条都有真实夹具要求，后续早班复核只可使用实际可追的曲线。heldFor 是尚未封盒的内部预留，物理 custody 单独上报。

priorNotice 是在库套件的旧方通知，实物尚未封箱；改换模块时重新确认通知所需时间见 swapDocumentationMs。原有通知可追查且有条件更换。slotOptions 描述同一冷区台位必须串行完成的时段。
