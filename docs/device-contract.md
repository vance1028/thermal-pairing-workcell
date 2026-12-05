# 设备来件

test、pulse 和 phase 是试验舱 JSON 行。test 包含 bay、fixture、serial、profile、token；pulse 给 monotonicMs、amp、volts、tempC；phase 给 token、phase、reason。amp 为正表示消耗母线，负值表示回馈；台账录入只记录合成数，不向真实设备发指令。撤销响应只表明舱已收到请求，状态另由 phase 给出。profile.neverPause 为以谱开始为基准的时间区段。规格允许分别引用不同性质的实测，但禁止将不同模块的实测互补到同一模块。配对阈值按新旧套件等级分别配置，均为合成值。

终端连接本机 TCP 接收端。每条来件采用 UTF-8 JSON，行末为 LF，外层字段为 kind 和 body。TCP 分块与消息边界独立，同一次连接可以传送多条来件。现场不同设备各自连接；示例文件合并记录了多个来件来源，文件行序表示记录顺序。现场配置取自 `fixtures/site.json`。合成数据不依赖外部服务。
