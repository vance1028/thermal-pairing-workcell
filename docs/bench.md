# 台架通讯

台架运行后，控制端和每个设备端均独立接受 TCP 连接。控制端以 UTF-8 JSON 行接收控制消息；设备端根据启动时公布的 wire 字段使用 JSON 行，或在 UTF-8 JSON 消息前加两个字节的大端载荷长度。单条消息载荷上限 16384 字节，TCP 分块不限于消息边界。

设备客户端在连接后可发 hello，包含 op 和 requestId。回读请求 op 为 read，还可附 boot 和 after，表示期望的启动周期与已收到的序号。响应注明 gap、仍能回读的 events 和该代次内的 recent 请求接收记录。设备通知含 device、boot、seq、timeMs、kind 和 body。不同设备的序号无可比性。其他设备请求需要 op、requestId、token 和业务实参。一个 token 在设备保留记录内的第二次请求会返回原接收记录。接收记录不构成实际物理完成的证明。

控制端 advance 的 to 字段采用场地模拟毫秒，将来件送到各设备连接。isolate、reconnect、power-cycle、drop-next-reply 通过 device 字段指定终端。power-cycle 使设备的序号和回读缓存失效，其他设备不受影响。drop-next-reply 在收到下一条设备命令后断开连接。capture 可读设备收到过的实际请求，包含设备身份和当时的设备代次。台架的控制端供现场模拟人员操作，与设备控制契约分开。
