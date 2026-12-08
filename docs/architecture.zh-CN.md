---
source_language: zh-CN
translation_status: source
---

# Property Order — 架构

本文是 Property Order 的权威现行架构说明。英文版用于同步阅读；实现、测试或英文文档与本文冲突时，以本文定义的边界和契约为准。

## 目标与非目标

插件增强 Obsidian Properties 的三个界面区域：顶层 YAML 列表属性中的值顺序、原生属性键候选以及原生属性值候选。它提供跨平台同属性拖拽、同笔记跨属性移动、三种 YAML 写回格式和原生键/值候选排序。

不支持嵌套列表、对象列表、多行 flow sequence、源码模式拖拽或跨文件移动；遇到这些结构时必须安全拒绝处理，不得修改笔记。解析、交互、DOM 和 Vault 的职责分别由独立模块承担。

## 分层与依赖方向

依赖从外层指向纯核心：

1. `src/core/`：纯 TypeScript 规则，不导入 Obsidian，也不访问浏览器 DOM。
   - `frontmatter/`：定位 frontmatter、解析顶层 flow/block 列表、诊断和局部重写。
   - `suggestions/`：对候选键和值进行隐藏、去重、置顶、置底和排序；名称比较器是设置页与原生候选菜单共享的唯一排序实现。
   - `interaction/`：指针拖拽状态转换和文档身份守卫。
2. `src/features/`：功能编排。
   - `value-order/`：负责指针会话和命令面板选值，把 pane 上下文、语义计划、最小写回事务、提交后对账与 pane 恢复反馈连接起来。两种入口共用内容提交与恢复边界。
   - `key-order/`：监听候选菜单、应用纯排序规则，把键盘选择桥接到可见候选顺序，并由 recent tracker 与 device-local store 管理已确认属性名称的严格 MRU。
   - `value-suggestions/`：解析按属性分组的候选行为，增强可识别的原生弹窗，跟踪已确认且仅本设备保存的选择次数，注入明确配置的自定义预设候选，在没有原生值弹窗时拥有回退弹窗，并在增强不再适用时精确恢复宿主状态。
3. `src/obsidian/`：Obsidian 和 DOM 适配边界。
   - `properties-dom.ts`：Properties 容器、pill 和属性名识别。
   - `native-suggest-dom.ts`：原生属性键和属性值候选菜单识别。
   - `pane-context.ts`：workspace leaf 与文件解析。
   - `editor-transaction.ts`：公开 editor transaction 的宿主兼容、精确核对、Properties 公开重载和持久化边界。
   - `metadata.ts`：通过公开的 Vault 文件枚举与 Metadata Cache 文件缓存，把 top-level frontmatter 转换为候选键/包含该属性的 Markdown 笔记数；设置页和候选控制器共享同一份可失效缓存。拖拽目标判定中，缓存存储形态只能佐证原生类型证据，不得单独定义属性类型。
   - `property-types.ts`：只读的属性类型证据边界，仅用于候选呈现。它通过公开的 `Vault.configDir` 定位隐藏配置目录，用 `DataAdapter` 读取 `types.json`，只映射 Obsidian 已知的存储类型名与内置默认属性；不支持或未登记的类型保持为 `unknown`。该注册表不得授权属性值拖拽或 frontmatter 写入。
4. `src/app/`：插件生命周期、设置持久化和设置页；已有属性名称通过 Obsidian 公开的 `AbstractInputSuggest` 呈现和筛选。
5. `src/shared/`：跨层设置 schema、共享类型、语言目录和完整界面词典。

`writeback.ts`、`pane-context.ts` 和 DOM adapters 分别承载内容写回、pane 身份与 Properties 呈现的可测试边界；新增协作者也遵循上述依赖方向，不另建内容提交路径。

## Frontmatter 局部重写契约

`src/core/frontmatter/index.ts` 只暴露稳定的公开 API，职责由以下文件承担：

- `bounds.ts` 按物理行读取到第一个闭合分隔线，识别 BOM，并逐行区分 LF、CRLF 和 CR。
- `property-reader.ts` 为一份不可变的 frontmatter 快照建立顶层属性键和 UTF-16 偏移索引。重复键没有可编辑条目。在顶层块映射中，只有后接空格、制表符或行尾的冒号才能分隔键和值。其他冒号可以是普通标量或键名的一部分。顶层的显式键、带标签或锚点的键以及别名键可能与普通键指向同一属性，出现这些写法时文本索引为只读。隐式数字、布尔值和空值键仍划分相邻值的边界，并阻止写入与它们同名的宿主属性。引号括起的字面键名在宿主中保持唯一时可以编辑。键盘排序与多行对齐检查可用同一份索引读取各个可见属性。
- `property-line.ts`：扫描顶层属性头，安全解码带引号的键，并支持键名中的冒号。
- `flow-list.ts`：中括号列表扫描和安全分隔。
- `block-list.ts`：无序列表项目、注释、空行和项目样式识别。
- `scalar.ts`：标量提取、安全引用和行尾注释分隔。
- `text-list.ts`：把宿主文本列表中的非字符串 token 按原始写法转换成字符串，同时保留项目位置和可附着注释。
- `rewrite.ts`：同属性排序、跨属性移动和目标格式选择。
- `diagnostics.ts`、`types.ts`：可诊断结果与共享模型。

纯写回只替换受影响的 source/target 属性片段，不对整个 YAML 文档 stringify。frontmatter 之外的正文和未受影响属性保持文本不变；`preserve` 模式还应保留受影响列表可保留的引号、注释、空行、项目样式和各物理行原有的换行符。列表增加行时沿用所在属性的换行方式，并保留下一属性或闭合分隔线前的末尾换行。真实拖拽通过 Obsidian editor 提交最小逻辑变更，以未保存正文和撤销历史为准。Obsidian 1.12.7 即使进行普通手动编辑，也会把已编辑的 CRLF/CR 笔记序列化为 LF；Property Order 不为对抗该宿主行为再追加第二次 Vault 写入。

标量解析与 Obsidian 暴露的 YAML core schema 类型保持一致：null、boolean、number（包括 infinity/NaN）和 string 必须彼此区分，Metadata/writeback 冲突快照同时比较标量类型和规范值。通用纯 YAML API 默认保留这些类型；真实拖拽已由 Obsidian 原生多值编辑器确认是文本列表，因此在成功操作中由 `text-list.ts` 把受影响属性的非字符串项目转换成字符串。转换使用原始 token：`0xFF` 变成 `"0xFF"` 而不是 `"255"`，空 block 项变成 `""`；已有字符串 token 在 `preserve` 下保持原写法。

| 当前格式 | `preserve` | `flow` | `block` |
| --- | --- | --- | --- |
| flow | 保留 flow 和原标量表示 | flow，安全规范化标量 | block，安全规范化标量 |
| block | 保留 block、项目样式、注释和空行 | flow；允许丢弃仅 block 可表达的项目注释/空行 | block；安全规范化并保留可附着注释 |
| empty flow | `[]` | `[]` | 空 block 头 |
| empty block | 空 block 头 | `[]` | 空 block 头 |
| scalar | 最小改动的单行 flow；显式 null 为空列表 | flow | block |

属性缺失、不是受支持列表、索引冲突或内容冲突时返回诊断，不写入部分结果。单引号、双引号、带逗号或 `#` 的标量必须安全解析；属性头行尾注释在转换成 flow 时必须保留合法空白分隔。

## 属性值编辑事务

`value-edit-session.ts` 定义一次内容编辑的身份与快照；`property-value-reconciler.ts` 只处理原始/已提交状态的 UI 对账和之后的 undo/redo，`properties-refresh-notices.ts` 拥有按 pane 隔离的恢复提示与 listener 清理。`src/app/keyboard-value-order-modal.ts` 负责单次选择和提交状态；更新期间不抢走模态焦点，关闭后沿用 Obsidian Modal 的焦点恢复，不追加手动聚焦。`property-list-alignment.ts` 供入口和对账共同核对原生列表与文本。

键盘命令从当前 Markdown pane 的可见原生 Properties 捕获源属性、值、文件对象与编辑器文本；捕获的属性和值数组不可变；对话框中的上移、下移、移至指定位置／首位／末位和移至属性末尾只形成操作意图。同属性目标表示最终索引，验证范围与非 noop 后只转换一次插入槽，不用多次相邻移动实现远距离重排。确认后重新核对捕获的身份与内容，再进入与指针操作相同的语义计划、最小 `editor.transaction()`、精确提交核验、保存及 UI 恢复流程。提交前取消不产生事务；更新期间对话框等待本次操作完成，失败或拒绝后不允许再次执行旧草稿。失效选择不会自动重试；该入口不通过 Vault 直写、私有属性 setter 或手工 pill 搬移提交内容。

`core/interaction/pointer-drag.ts` 是纯状态机。它把 mouse/touch/pen 的按下、移动、长按计时、释放和中断转换为 `start`、`cancel`、`finish` 等动作，不访问 DOM。`value-drag-controller.ts` 只编排动作和资源生命周期：

1. 从发起 pill、Properties 容器和 pane 捕获 source 属性、source 索引、精确 pill 节点、文件路径以及该 leaf 的公开 `MarkdownView.editor`。编辑器文本是唯一的内容与冲突基底；可见 pill 顺序必须与 YAML 一致，source 才可参与操作。
   按下指针或打开移动端菜单时即记录这组信息。在选择菜单操作、按下已就绪的值以及达到起拖阈值时再次核对。仅正文发生的编辑可以保留。
   松手时必须实际指向发起拖动的窗格中的可见目标。浮层挡住属性行时，即便指针仍在该行范围内，也会取消此次拖放。

2. 由 `drop-targeting.ts` 在同一 pane 内解析一个明确状态：受支持列表、受支持的类型不匹配列表、已确认非列表或未知。正常列表使用 Obsidian 原生多值容器。

   Obsidian 1.12.7 会把标量或混合存储显示成一个类型不匹配字段。插件只在原生列表图标和警告同时存在时把它当成列表证据，不读取私有 `types.json`。单标量字段可以作为唯一 source 或 target。

   混合数组字段无法表达具体 source 索引，因此不能猜测来源；只有可读、无歧义的逗号分隔显示与当前 YAML 完全一致时，才允许作为 append target。只有原生非列表证据并由标量存储形态佐证时才显示“非列表”提示；未知属性行静默取消。
3. 由 `drag-dom.ts` 管理预览、指示器、拒绝目标和 cursor class，但不得移动、删除或复制宿主的属性 pill；取消路径必须完全清理。经过拒绝目标不产生 Notice，只有在其上松手才由 controller 提示。

4. 在 pointer release 和原生输入失焦后，先重新验证 leaf、文件、编辑器、属性键、editor kind、精确 source/target 节点、可见值与当前 YAML，再开始规划。同属性重排生成一个精确属性 change；跨属性移动生成两个互不重叠的精确属性 change。

   写入前，源和目标中各项的 YAML 类型、顺序和将要写出的文本必须与最初一致，包括非字符串值的原始写法。拖动期间新建或变得可读的目标不能接收这次移动。指针操作还会在属性输入框失焦后重新检查拖动设置。
   重排开始前，当前视图的 Markdown 必须与事务编辑器一致。同一路径的其他窗格也必须显示相同的 Markdown，并继续指向同一个文件。事务完成后，Obsidian 同步改动期间其他窗格可以暂时显示原文。若出现不同的正文版本，则取消重载或保存。保存前，原窗格和编辑器必须同时显示完整的预期结果，且视图模式仍与事务开始时相同。之后重试刷新属性也会重新核对当前视图。

   所有 change 都以同一份原始编辑器文本为坐标基底，并通过一次公开的 `editor.transaction()` 原子提交。`editor-transaction.ts` 把精确 origin `"set"` 隔离为 Obsidian 1.12.x 的兼容细节；功能层不得复制这个字符串，也不得依赖私有 transaction API。

   事务开始前必须再次核对所有权。等待一个宿主事件循环后，编辑器文本必须与完整规划结果逐字一致。如果内容已经成功应用后才失去所有权，应归类为“内容已应用但未安排持久化”，并提示用户手动保存，而不是误报为 aborted。

   文本不变表示安全写入失败；出现第三种内容状态则报告 divergence，不自动追加回滚事务。显式 property-level null 视为空列表；对象、重复属性键和复杂结构仍安全拒绝处理。

编辑器仍是内容与冲突判断的唯一基底，因此尚未落盘的正文修改会被保留；同属性或跨属性的一次成功拖拽都只形成一个撤销步骤。controller 在 pointer release 时单次抑制该拖拽产生的尾随 click，并让 source/target 原生输入失焦，避免 Obsidian 的聚焦保护跳过控件重建。

只有编辑器 buffer 精确匹配规划结果后，`editor-transaction.ts` 才可调用公开 `MarkdownView.setViewData(committedContent, false)`，以同一份已提交内容重建 Properties，确认该调用没有产生第二次文本变更，再调用公开 `MarkdownView.requestSave()` 安排持久化；在宿主事件循环后以及重建后都必须重新确认原 leaf、文件、view 和 editor 身份。指针拖拽写回返回精确提交后，controller 在第一次 Properties 等待前立即调用公开 `editor.focus()`，使 CodeMirror 接管平台撤销/重做；重建和对账结束后，仅当焦点仍在 `body`、拖拽开始前捕获的旧焦点 owner、已经断开的旧节点或本次受影响的 Properties 行内，且提交后的 pointer/焦点导航/window 用户意图 generation 没有推进时，才受守卫恢复一次。

用户主动转焦会使该恢复资格失效；未产生精确提交的路径不得调用它。提交前的 drag/DOM 所有权与提交后的文档身份必须分离：window blur 或插件卸载可以清理拖拽 UI，但不得阻止已经精确提交且仍属于原文档的内容安排保存。

`requestSave()` 失败属于独立的持久化调度失败：编辑器内容仍视为已提交，指针拖拽仍取得撤销焦点，同时提示用户先手动保存，不得误报为内容 divergence。原生属性 setter、Vault 直写和手工移动 pill 都不是写回或恢复手段。

随后 controller 根据当前有效 transaction 状态逐项证明受影响的 Properties 行：buffer 等于 committed content 时继续提交后对账，精确等于本次 transaction 的 original content 时视为合法的立即 undo；再次成为 committed content 可视为 redo。两种状态都只按当前 buffer 对账，不报告 divergence，也不重新应用 transaction；只有第三种内容才是 divergence。

初始拖拽收尾结束后，controller 通过公开的 workspace `editor-change` 事件为每个 pane 保留精确的 original/committed 状态对，并只为同一 editor 后续发生的 undo/redo 安排受守卫的纯 UI 对账；该路径不得新建 transaction、重载 view、请求保存或拦截历史快捷键。内容进入第三种状态、pane/file/editor 被复用、DOM 断开、窗口关闭或 controller 卸载都会使状态对失效。

若公开视图重建后仍陈旧，`metadata-editor-refresh.ts` 从同一 editor buffer 重新提取 frontmatter，以公开 `parseYaml` 创建全新属性对象，并只在 file、view、editor、document、pane、宿主 owner、宿主容器归属与内容身份全部匹配，且当前 DOM 中仍可解析的受影响列表行已失焦时调用一次隔离的 `metadataEditor.synchronize()` 能力。该适配器只能请求宿主重建 UI，调用前后都验证 editor 文本不变；controller 等待宿主后还必须再次验证 buffer，再对账正常多值编辑器或受支持的类型不匹配编辑器。

能力缺失、抛错或对账失败时，每个原 pane 独立保留一个持久 Notice 与“刷新属性面板”操作：每次点击都重新选择当前精确匹配的 original 或 committed buffer 状态，再以该状态重试公开 `setViewData()`，必要时走同一受守卫适配器；操作期间发生合法 undo/redo 时重新开始当前状态的对账，不得误报 divergence。一个 pane 的成功、失败或关闭不得清除另一个 pane 的有效操作，layout 变化会只清理已经断开的 pane。

成功后关闭对应提示，失败后才建议重新打开笔记。插件不得自动关闭或重开 leaf。

写入不生效、活动 leaf/file/editor 改变、DOM 消失或被复用、`pointercancel`、Escape、window blur、noop drop 或内容冲突都必须安全取消。

移动端的 `PropertyValueOrderController` 监听 Obsidian 原生属性值 `contextmenu`，通过公开的 `Menu.forEvent` 只追加一项操作，不抑制或替换宿主菜单。用户选择后，只把该 pill 置为 15 秒单次待拖动状态；下一次 touch/pen 按下走纯状态机的 `startOnMove` 路径，移动达到鼠标级阈值后开始拖拽，并只消费一次。点击其他位置、Escape、超时、插件卸载、DOM 失效和事务清理都会取消该状态。仅在已经待拖动的按压期间抑制第二次原生菜单和默认触摸移动。若无法取得共享菜单，辅助函数 fail open，不改变宿主行为。

桌面应用中的触屏 Windows 设备保留直接两阶段触摸路径：pill 使用 `touch-action: manipulation`，进入 dragging 后才由临时 capture、non-passive `touchmove` listener 阻止默认动作；触屏或手写笔已开始拖动时，捕获阶段的 `contextmenu` 监听器会阻止原生菜单弹出。普通鼠标右键仍可打开菜单。

浮动预览锁定 source pill 的实际渲染宽高，并以单行省略方式显示；定位使用预览自身 document 的 visual viewport，缺失时回退到该 window 的 layout viewport。过大的预览会缩小，每次移动都限制在 viewport 边距内，因此窄桌面窗口和次级窗口不会把预览挤成屏外竖条。`drag-dom.ts` 按计算后的 inline direction 处理插入几何，包括 RTL 换行；它只滚动命中点下可滚动祖先或 pane root，每帧步长最多 20 像素。document 所有的 polite live status 播报拖拽开始与目标变化，每条取消路径都与预览、指示器和 cursor 状态一起清除该 status。

三个功能控制器都以各自的 document 为资源所有者；插件必须在 controller 首次初始化前把幂等 disposer 登记到运行时回滚栈，controller 也必须在首次挂载 observer 或事件 listener 前登记对应 document owner。初始化中途失败、窗口关闭或插件卸载时，资源按逆序释放，单项 cleanup 异常不得阻断其余 document 的恢复。

## 属性键候选的 fail-open 契约

所有 Obsidian Properties/候选菜单选择器集中在 `src/obsidian/`。候选排序开启时，`key-suggestion-controller.ts` 通过每个 document 的 MutationObserver 收集结构和可见性变化，并在一个 animation frame 内合并增强。全 document observer 明确忽略字符内容变化；第二个 observer 只观察当前已跟踪属性名称候选菜单内部的文本变化。桌面端初始化时扫描当前 document，以兼容插件启用前已经打开的菜单；Android 启动期不执行整页首扫，只观察之后实际挂载的候选菜单，避免在 WebView 增量装载工作区时占用主线程。功能关闭时 observers 会断开；重新开启时先观察再显式扫描当前 document。只有 adapter 同时确认 Properties 上下文、支持的菜单容器以及候选项共同父节点时，controller 才能排序。

增强复用原节点，并记录原生顺序和可见性。只有候选本身及全部祖先均未被 HTML `hidden`/`aria-hidden`、插件隐藏 class 或计算样式 `display: none` / `visibility: hidden|collapse` 隐藏时，才进入可见导航顺序。键盘桥只在已增强菜单对应的属性名编辑器仍持有焦点时工作，按可见 DOM 顺序处理不带修饰键的 ArrowUp/Down、Home/End、PageUp/PageDown；macOS/iOS 另支持 Ctrl+P/N。带 Shift、Alt、Meta 或其他 Ctrl 组合的导航键交回原生编辑器，保留文本选择与光标移动。桥接直接维护可见 DOM 项的原生 `is-selected` class，不派发合成 mousemove，也不读取或修改 Obsidian 私有数组；Enter 直接激活当前可见 DOM 项，全部隐藏时会被阻止。

属性名与属性值候选都在前台编辑器活动时取得 Obsidian 键盘 scope，先于宿主原生按键处理执行可见顺序导航。编辑器或窗口失焦时释放 scope；后台刷新不得重新取得它。

设置禁用、菜单复用、窗口关闭或插件卸载时必须恢复原生状态并清理 observer、键盘 listener 和活动菜单引用。如果宿主选择状态无法同步，controller 立即恢复该菜单；菜单无法识别、DOM 结构不匹配或候选文本不可读时不修改任何节点。上述路径都以保留 Obsidian 原生输入、选择和关闭行为为 fail-open 结果。

宿主行标记可能省略原生键输入框两端的不换行空格或全角空格。此时以该行所在面板的当前 YAML 核对：按宿主写法只对应一个键且与输入框的原始键完全一致时才继续。来源含糊或无法读取时交还原生处理。仅在这一情形读取当前面板的 frontmatter，内容未变时复用已解析的键索引。

属性名和值候选根据当前输入框的 ARIA 关联或 DOM 包含关系识别原生弹窗。没有显式关联时，只接管唯一可归属的可见弹窗；存在歧义时保留原生顺序和输入。独立弹窗和原生弹窗中的插件预设都在激活时读取修改前的值，提交成功后才等待 Metadata Cache 确认。

recent tracker 只捕获已增强属性名候选上的主指针按下、键盘 Enter/Tab 候选激活，以及属性名编辑器的 Enter、Tab、change 和 focusout 提交意图；普通 `input` 事件不会更新历史，因此输入过程中的中间草稿不算提交。hover、方向键浏览和单纯聚焦也不会直接写历史。

与候选或显式按键 action 处于同一浏览器 task 的伴随 change/focusout 信号会被抑制，既避免把半成品草稿变成第二个 action，也不会遮蔽后续独立的 focusout 提交。每次意图都会重新解析所属 pane 和文件，从 Metadata Cache 快照当前提交前键集合，再等待该精确文件的 `changed` 事件。

桥接后的 Tab 会携带精确的 `KeyboardEvent` 身份，document listener 因此不会再创建第二个 typed action；同一次 `keydown` 处理结束后，再等待两个 microtask 周期并记录编辑器最终解析出的值，让宿主安排的 microtask 先稳定下来，从而兼容原生候选索引滞后，同时不会接受无关缓存增量。只有新缓存确认精确属性名称已从不存在变为存在时，store 才把该名称移动到 MRU 首位。

每个 document 保留最多十项短期待确认队列，使不同 pane 的快速连续提交不会互相覆盖；队列只保留弱 editor 身份，不强引用 DOM 节点。删除、超时、文件或 document 身份丢失、设置禁用、清除历史、插件卸载和未确认提交都会丢弃待确认项。

短期 age guard 只存在内存，不写入历史。

打开的属性名菜单启用类型分组时，所属 document 每秒检查一次 `types.json`。注册表合并多个窗口的并发读取，只有类型映射变化才重新分组。没有可见菜单、关闭分组或关闭窗口后停止检查；增强停用或插件卸载后才完成的读取不得再装饰候选。

## 设置与即时生效


`src/shared/settings.ts` 当前 schema 版本为 8。加载时先按版本逐步迁移旧设置，再归一化未知或非法值。schema 5 到 6 导入可等价表达的精确属性行为，schema 6 到 7 新增默认关闭的属性键候选类型分组。

启动加载在同一个共享存储队列操作内读取、判断迁移并发布运行时与基线。若首次读取需要迁移，写入前再次读取，并以最新存储、已载入基线和当前本地设置进行三方合并；最新数据已是当前 schema 时不写旧快照，未来 schema 只加载兼容字段、不自动写回。写入后只合入期间未被本地改动的字段，并同步持久化基线；卸载后的读取结果不得启动迁移写入。失败保留内存设置与未保存状态，显式重试沿普通保存路径执行。队列仅协调插件内存储操作，不能消除外部进程在最后读取与写入之间的竞争。

schema 7 到 8 将属性值旧规则的原始文本保存到只读的 `valueSuggestionLegacyRules` 归档，并移除旧运行时字段。运行时只使用分组模型；recent、通配符、置顶、置底或隐藏规则不猜测转换为不同含义，原文保留供手动配置替代规则。仍处于待迁移状态的 schema 6／7 还会按 key 与行为精确移除旧导入器生成但实际被遮蔽的条目；已采用的分组设置和另行配置的不同现代行为保持不变。默认数组、归一化结果和保存快照中的归档数组都使用独立引用。

界面和完整 README 支持 12 种语言：英语、简体中文、繁体中文、德语、法语、西班牙语、葡萄牙语、俄语、日语、韩语、越南语和阿拉伯语（`ar`）。工程文档继续维护简体中文源文与英文配对翻译。

`src/shared/locale-catalog.ts` 统一提供语言 ID、自称名称和顺序，供设置菜单、设置校验和 README 检查器共用。每份 `src/shared/locales/` 词典都必须完整实现 `TranslationDictionary`，包含英文源词典的全部键，并保留每条文案中占位符的名称与数量；不能用展开英语词典或缺键回退代替翻译。

用户显式选择的插件语言优先。“跟随 Obsidian”通过公开的 `getLanguage()` 读取宿主界面语言，再归一化大小写、下划线和地区别名。中文的 `Hans` / `Hant` 脚本标记优先于地区：`zh-Hans-TW` 使用简体中文，`zh-Hant-CN` 使用繁体中文；没有脚本标记时，`TW`、`HK`、`MO` 使用繁体中文，其他中文地区使用简体中文。不支持的语言回退到英语。已有的 `auto`、`en`、`zh-CN` 和 `zh-TW` 持久化 ID 保持不变，新增语言不需要改变设置 schema。

命令式设置页每次渲染都在插件自有的 `.property-order-settings-content` 容器上设置 `lang` 和 `dir`。语言来自 `getResolvedLocaleCode()`，解析为 `ar` 时使用 RTL，其他支持语言使用 LTR；宿主可复用的设置容器和 document 属性保持不变。页签导航按最近的显式方向处理左右键，Home/End 仍选择逻辑首项与末项。重绘或关闭设置页时，现有清理流程移除该内容容器，并释放页签的动画帧和 resize listener；异步保存不向宿主容器写入语言或方向。

键候选排序只接受 `name`、`recent` 和 `usage`。`name` 依次排列数字、拉丁字母、按拼音排列的中文和其他字符；`recent` 使用严格 MRU，并让未记录候选回退到名称排序；`usage` 按包含该属性的缓存 Markdown 笔记数降序排列，并用同一名称比较器处理平局。`usage` 只是兼容的持久化枚举名称，不表示交互次数。旧 `alphabetical` 值没有迁移别名，会回落到默认 `name`。迁移结果由插件持久化。

设置页与实际 Properties 候选菜单必须调用 `src/core/suggestions/property-names.ts` 的同一比较器。`order-keys.ts` 先应用隐藏规则，再按配置顺序展开置顶规则。启用属性类型分组时，只对普通候选分组，顺序固定为文本、列表、数字、复选框、日期、日期与时间、标签和 unknown；当前的 `name`、`recent` 或 `usage` 排序只在各组内部生效，置顶和置底候选始终位于类型组之外。普通区在 `recent` 下依次放置历史中仍存在的名称并以名称顺序排列未记录项，在 `usage` 下按笔记数与名称平局规则排列；置底规则最后应用。同文件导出的纯 `explainPropertyKeyRules()` 复用精确相同的通配匹配器，返回每类首个匹配规则与按“隐藏 > 置顶 > 置底”计算的最终位置，供设置页解释冲突。设置页的置顶、置底和隐藏列表复用一个具体的属性名称建议组件；该组件只负责过滤、排除已配置项和选择回调，不复制排序规则，也不扩展成与当前业务无关的通用框架。

属性笔记数由设置页与候选控制器共享惰性缓存。每次全量扫描对每种原始属性名只做一次规范化，保留首次出现的拼写，同一篇笔记内的大小写变体仍只计数一次。规范化映射仅在该次扫描期间保留。文件级缓存事件会比较该文件此前的属性名或已查询属性的去重值，仅让受影响的统计失效。文件事件之后的链接解析会保留完整快照。移动文件夹或将文件从 Markdown 路径移出、移入时可触发全量刷新。仅重命名附件时保留已有统计。缺少文件信息的通知和启动时尚不完整的缓存也可触发全量刷新。没有菜单打开时不安排 animation frame，也不遍历 Vault；只有 `usage` 排序真正显示菜单或设置页请求属性名时才重新遍历 Markdown 文件缓存。`name` 和 `recent` 排序不请求该计数，因此不会为排序遍历 Vault。

recent store 使用 Obsidian 公开的 `App.loadLocalStorage()` / `App.saveLocalStorage()`，以 namespaced key 在当前 Vault、当前设备保存一个版本化的精确字符串数组。数组顺序本身就是严格 MRU，最多 100 项，不保存时间戳；重复确认只把精确同名项移到首位，当前候选中不存在的陈旧项被排序器忽略。读取失败、未知版本或畸形数据按空历史 fail open；后台 MRU 写入失败时保留本次会话的内存顺序，不影响原生属性编辑。只有 Metadata Cache 确认成功提交且顺序实际变化时才写入这一小数组；该状态不进入 `data.json`，不参与 Obsidian Sync。“清除最近使用历史”先取消待确认意图，再清除当前 Vault、当前设备的内存历史并立即刷新候选，不修改设置、笔记或其他 Vault；如果 local-storage 删除失败，界面会提示旧的已保存历史可能在重启后恢复。

属性值选择次数使用另一份版本化 local-storage map，并分别限制属性数与精确值数。确认 tracker 保存绑定到精确文件、属性和值的短期待确认意图；只有 Metadata Cache 证明该值数量增加，且该属性使用选择次数排序或 Custom 普通区使用该排序时，才递增次数。

每个新意图的提交前基线取 Metadata Cache 与当前 pane 编辑器中该精确值数量的较大值，即 `max(cacheCount, editorCount)`；编辑器内容无法核对时只使用缓存数量。这既覆盖尚未进入缓存的本地新增，也避免把陈旧编辑器中较低的数量误当作新基线。连续选择时，较早意图由其来源 pane 的文本佐证，且原 view 必须仍绑定同一文件与 editor；切换到陈旧的同级 pane 不会丢失这份佐证。未落入来源文本或无法核对的旧意图被新选择替换。

待确认队列仍按 document 管理，但每次缓存事件在所有队列间共享新增值的出现位置：每个高于提交前基线的实际出现最多确认一次，重复竞争的意图同时消耗，不得留给无关的后续增加。确认回调按跨窗口的原始激活顺序执行。该规则依据缓存快照中的净增加，不把未反映在快照中的增加后删除，或完全被撤销的编辑推断为成功选择。

值保留精确字符串身份，包括有意义的非 ASCII 首尾字符。次数状态不进入 `data.json`，也不参与 Sync；设备本地写入失败时保留本次会话计数，清除次数不会修改笔记或自定义预设配置。

所有受支持 Obsidian 版本都使用自定义 General、Value order、Key suggestions、Value suggestions 四个选项卡；所有命令式设置控件继续读写 `propertyOrderSettings`。该页签界面提供 `tablist`/`tab`/`tabpanel`、本地化标签栏名称、`aria-selected`、roving `tabindex`、左右方向键、Home/End 和重渲染后的焦点保持。

declarative definitions 保持为空，避免 Obsidian 绕过这套布局。选项卡在窄宽度下保持单行横向滚动，活动标签在初次布局和 viewport resize 后自动进入可视区，纵向溢出被隐藏；RTL 滚动允许负的 `scrollLeft`，按实际布局方向限制范围。桌面精细指针下最小高度为 34px，粗指针下为 44px。

Key suggestions 提供三组属性规则编辑器、“清除最近使用历史”和临时规则测试框。

Value suggestions 提供默认行为选择和“本页属性排列”。后者只排列规则卡片中的属性胶囊与 Custom 的属性列表，不改变笔记中的属性顺序或值候选顺序。六种互斥行为的规则卡片按需添加，每张都有行为选择、可移除胶囊和属性输入框。输入框按需读取 Vault 已发现 key 与插件当前已配置 key；局部更新保留滚动和焦点。Custom 编辑器放在自己的规则卡片内，一侧选择属性，另一侧编辑置顶、普通、置底三段候选。选择次数的清除入口只处理本设备记录。

规则卡片、Custom 编辑器，以及需要重绘页面的开关和语言选项，都在用户操作时更新内存设置并同步刷新界面，随后等待持久化结果。保存尚未完成时，规则卡片仍按当前内存状态接受后续行为切换与属性添加。延迟保存完成不会重新刷新编辑器或输入框，避免覆盖后来输入的草稿、光标位置或当前选中的属性；保存失败仍沿用统一的未保存状态和重试入口。属性名选择器每次查询都从当前设置读取预设属性名，避免只保留打开页面时的快照。

已属于其他分组的 key 仍可选择，确认后才原子移动。归档的属性值旧规则以只读方式展示，并说明它们不再控制候选；下方始终提供当前分组设置。

窄布局会纵向堆叠添加控件并把 Custom 两栏折叠为单列，但不改变持久化行为。

设置保存失败时，设置页保留当前内存快照，显示本地化 Notice 和带 `role="alert"` 的未保存状态，并提供重试按钮。重试保留失败批次所需的属性名或属性值候选刷新；成功后清除未保存状态。每次保存前重新读取 `data.json`，并相对上次持久化基线执行三方合并：当前设置界面修改过的键优先，外部并发修改的其他键保留，未来 schema 的未知字段保持原样。属性行为规则和自定义候选按属性名分别合并，忽略名称大小写。两端同时改动同一属性的同一条规则时，以本地编辑为准。Obsidian 的 `onExternalSettingsChange()` 也使用这个合并规则。保存和外部同步都会比较合并前后的设置。当前标签页用到的设置发生变化时，页面会在下一次编辑前显示合并结果；其他标签页的设置变化不触发当前页重绘。重绘后，同一属性、同一输入栏内尚未提交的文本和选区会恢复。切换属性值候选开关时，只更新开关提示。切换插件语言时，命令面板中的名称也随之更新。模块级存储队列保证旧实例的在途写入先完成、替代实例再读取；已卸载实例不得启动新保存，因此旧实例延迟写入不能覆盖替代实例已经读取并编辑的设置。

controller 不缓存会影响后续交互的旧设置：value drag 在下一次指针事件读取当前设置；key-order 设置变化后立即重新增强或恢复菜单，无需重载插件。

## 验证与发布边界

- 自动回归覆盖：`tests/core/`、`tests/features/`、`tests/obsidian/`、`tests/shared/` 和 `tests/app/`。
- 产品边界：[`product-requirements.zh-CN.md`](product-requirements.zh-CN.md)。
- UX 契约：[`ux-spec.zh-CN.md`](ux-spec.zh-CN.md)。
- 自动门禁、真实宿主矩阵与验证边界：[`testing-strategy.zh-CN.md`](testing-strategy.zh-CN.md)。
- 发布前必须通过 `npm run check`；该命令依次执行 Obsidian 官方 ESLint、确定性文本格式、README 与稳定双语文档门禁、`npm run typecheck`、`npm run test:coverage`、`npm run build` 和 `npm run check:release`。最终检查要求可重现 bundle，并把生产 `main.js` 限制在 450,000 B 以内。12 份界面词典随同一个 `main.js` 离线打包；构建保留 UTF-8 字符，避免非 ASCII 转义增加体积。此回归预算包含完整词典的成本，不是 Obsidian 平台限制。
- 插件语言设为“跟随 Obsidian”时，通过 `getLanguage()` 跟随 Obsidian 当前界面语言；用户显式选择的插件语言始终优先。最低支持的 Obsidian 版本为 1.12.7，所有已发布版本的兼容关系继续以 `versions.json` 为准。
- 生产构建把 `main.js`、`manifest.json` 和 `styles.css` 直接生成到 `dist/` 顶层，使源码构建审查与本地发布检查使用同一套标准路径。`.node-version`、`package.json` 的 `engines.node`/`packageManager` 与运行时门禁共同固定 Node.js 24.19.0 和 npm 11.17.0。仓库内 release-core runtime 与相邻 lock 精确绑定共同实现；薄适配器只声明插件身份、样式策略和远端，独立 clone 不依赖私有 workspace。
- 仓库内 release-core runtime（精确版本与源码身份见[锁定文件](../scripts/vendor/obsidian-release-core.lock.json)）与薄适配器统一管理确定性的 Candidate Bundle 和生成的独立工作流。获授权的稳定版本 tag push 或该 tag 上的手动 publish 派发共用流水线；手动 verify 模式保持只读。CI 安装锁定依赖，执行一次 release:check，验证 Bundle 源码，并固定 artifact ID/digest。发布核对精确事件、源码、tag、传输字节和 SLSA 构建证明；先下载验证草稿，再发布 immutable Release，最后下载回验。产品验收按改动选择代表性场景并单独报告；影响本次发布的已确认严重产品缺陷应阻塞对应发布；宿主或工具缺项保留未验范围，按风险判断是否延后，不自动阻塞所有发布，也不增加一律再次确认的步骤。只有实际观察通过的范围可声称已验收。完整宿主矩阵不要求每版重跑，CI 不自动检查宿主覆盖，独立克隆无需外部编排。
- 首次 attestation 前的只读 GitHub 预检与发布后核验都读取 immutable 稳定 Release、托管字节、附件 metadata digest、provenance 与远端标签。既有同标签 Release 只有全部身份已经精确一致时才是零写入 no-op；任何冲突必须在远端写入前失败并提升版本。数字版本标签 ruleset 与仓库级 immutable Releases 仍是管理员控制的外部前置，workflow 只记录并依赖，不读取或修改管理设置。

声称 DOM 交互与视觉宿主验收完成时，必须具备测试策略规定的证据；影响本次发布的已确认严重产品缺陷应阻塞对应发布；宿主或工具缺项保留未验范围，按风险判断是否延后，不自动阻塞所有发布，也不增加一律再次确认的步骤。只有实际观察通过的范围可声称已验收；纯文档或无宿主影响的改动可说明理由后省略。明确列入产品非目标的能力不作为未完成发布项。

属性值候选复用属性名称候选的原生快照生命周期。一个外层原生弹窗只拥有一份宿主快照；同步属性值节点时使用保留精确值的解析器，纯空白值也必须保留节点与原生顺序。每次重新取原生快照前先移除插件自有预设项，避免把插件节点误当宿主证据。分组行为解析先查精确 key，再回退到一个全局默认。命中 `none` 时先恢复原生快照，再隐藏全部候选并清除选中状态，同时保留属性值编辑器。`custom` 从原生标签、缓存词汇、保留的预设值、笔记数以及仅本设备保存的已确认选择次数规划“置顶 + 普通 + 置底”；原生不存在的预设值使用插件自有节点，但激活后仍通过当前聚焦的原生属性值编辑器提交。没有可识别原生弹窗时，由 document 所有的回退弹窗呈现同一份自定义计划，并服从最终可见键盘顺序；焦点离开、Escape、停用、窗口关闭或卸载都会移除。长候选列表只渲染视口附近的行和当前选中项，滚动和键盘均可到达全部结果。笔记数缓存失效只为当前确实需要笔记数的原生弹窗所在 document 安排刷新；无关的 `body` child-list 变化不会触发重扫。运行时规划只读取分组设置。`PropertyValueSelectionTracker` 确认当前选择次数的更新；旧的属性值 MRU 存储和排序引擎已经移除。属性键 MRU 仍是独立的受支持功能。
