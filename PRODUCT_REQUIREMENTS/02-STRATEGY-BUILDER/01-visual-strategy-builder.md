# Visual Strategy Builder Requirements

> **Module:** Strategy Builder
> **Page:** Visual Strategy Builder (Drag-and-Drop)
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P0 (Core Feature)

---

## 1. Overview

The Visual Strategy Builder provides a drag-and-drop, node-based interface for creating trading strategies without writing any code. Users connect condition nodes, logic gates, and action nodes on a canvas to define entry rules, exit rules, and risk management. The visual definition is serialized to JSON and compiled into executable TypeScript code that runs on the Strategy Engine. This builder is the primary strategy creation tool for users who are not programmers.

---

## 2. Page Layout

```
+------------------------------------------------------------------+
| Header: Strategy Name (editable) | Instrument Selector | Save    |
+------------------------------------------------------------------+
| Node       |                                          | Config   |
| Palette    |         Main Canvas Area                 | Panel    |
| (left      |         (pan, zoom, drag-drop)           | (right   |
|  sidebar)  |                                          |  sidebar)|
|            |                                          |          |
| - Entry    |   [Node] ---> [Logic] ---> [Action]      | Selected |
| - Logic    |      |                        |          | node     |
| - Action   |   [Node] ----+           [Exit Node]    | params   |
| - Exit     |                                          |          |
+------------------------------------------------------------------+
| Validation Bar: Errors/Warnings | Backtest | Paper | Live        |
+------------------------------------------------------------------+
```

---

## 3. Functional Requirements

### 3.1 Canvas

The canvas is the central workspace where users build strategies by placing and connecting nodes.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-001** | **Pan and Zoom Canvas** | Implement a full-screen canvas that supports panning via click-and-drag on empty space (middle mouse button or hold Space + left-click) and zooming via scroll wheel. Zoom range: 25% to 200% of default size. Zoom centered on cursor position. Display the current zoom level in the bottom-right corner (e.g., "100%"). Double-click on empty space to reset zoom and center the canvas on all nodes. The canvas should use hardware-accelerated rendering (CSS transform or Canvas/SVG) for smooth performance with up to 50 nodes. |
| **FR-VSB-002** | **Grid Background** | Display a subtle dot-grid or line-grid background on the canvas for visual alignment reference. Grid spacing: 20px at 100% zoom. The grid should scale with zoom level. Nodes snap to the grid when placed or moved (snap to nearest grid intersection). Provide a toggle to enable/disable grid snapping in the toolbar. Grid color should be a subtle gray that is visible but not distracting (e.g., #E5E7EB on light theme, #374151 on dark theme). |
| **FR-VSB-003** | **Mini-Map Navigation** | Display a mini-map in the bottom-left corner of the canvas (approximately 200px x 150px). The mini-map shows a birds-eye view of all nodes on the canvas. A viewport rectangle on the mini-map indicates the currently visible area. Users can click-and-drag the viewport rectangle to navigate. The mini-map is collapsible (toggle button). It is especially useful for complex strategies with many nodes spread across the canvas. |
| **FR-VSB-004** | **Undo/Redo** | Implement full undo/redo functionality. Ctrl+Z (Cmd+Z on Mac) undoes the last action. Ctrl+Shift+Z (Cmd+Shift+Z on Mac) redoes. Undoable actions include: node placement, node deletion, node movement, connection creation, connection deletion, parameter changes. Maintain a history stack of at least 50 actions. Display undo/redo buttons in the toolbar as well. After a save, the undo history is preserved (not cleared) to allow undoing after save. |
| **FR-VSB-005** | **Canvas Toolbar** | Display a floating toolbar at the top of the canvas with: (1) Undo/Redo buttons, (2) Zoom in/out/reset buttons, (3) Grid snap toggle, (4) Auto-layout button (arrange nodes automatically), (5) Select All / Delete Selected, (6) Fullscreen toggle. The toolbar should be semi-transparent and not obscure nodes beneath it. |
| **FR-VSB-006** | **Multi-Select and Grouping** | Users can select multiple nodes by holding Shift and clicking, or by drawing a selection rectangle (click-drag on empty space without Space held). Selected nodes can be moved together, deleted together, or grouped into a visual group (named container). Groups are purely visual and do not affect execution logic. |
| **FR-VSB-007** | **Auto-Layout** | Provide an "Auto Layout" button that automatically arranges all nodes in a left-to-right flow based on their connections. Use a directed graph layout algorithm (e.g., Dagre). Entry conditions on the left, logic gates in the middle, actions on the right, exit conditions on the far right. Animate nodes to their new positions over 500ms. |

### 3.2 Node Types - Entry Conditions

Nodes that define when a strategy should enter a position.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-010** | **Indicator Condition Node** | Create a configurable node for indicator-based conditions. The node displays: "When {indicator} {comparator} {value_or_indicator}". Configurable parameters: (a) **Indicator**: dropdown with SMA(period), EMA(period), RSI(period), MACD(fast,slow,signal), Bollinger Bands(period,stddev), VWAP, SuperTrend(period,multiplier), ATR(period), Stochastic(K,D,smooth). Each indicator has its own sub-parameters (e.g., SMA requires a "period" input). (b) **Comparator**: "crosses above", "crosses below", "is above", "is below", "equals" (with tolerance). (c) **Value or Indicator**: either a fixed numeric value or another indicator (enabling indicator-vs-indicator comparisons like "RSI crosses above 70" or "SMA(10) crosses above SMA(20)"). The node has one boolean output port: TRUE when condition is met. Visual: blue-colored node with indicator icon. |
| **FR-VSB-011** | **Price Condition Node** | Node for price-based conditions. Display: "When price {comparator} {value_or_indicator}". Parameters: (a) **Price field**: Close, Open, High, Low, VWAP (dropdown), (b) **Comparator**: "is above", "is below", "crosses above", "crosses below", (c) **Reference**: fixed price value (numeric input) or a dynamic reference (SMA, EMA, VWAP, Bollinger upper/lower band). Example: "When Close crosses above SMA(20)". One boolean output port. Visual: green-colored node with price icon. |
| **FR-VSB-012** | **Time Condition Node** | Node for time-based conditions. Two modes: (a) **Exact time**: "At {HH:MM}" — fires once when the specified time is reached, (b) **Time range**: "Between {HH:MM} and {HH:MM}" — outputs TRUE during the specified time window. Time is in IST (Indian Standard Time). Validate that times are within market hours (9:15 AM - 3:30 PM). One boolean output port. Visual: orange-colored node with clock icon. |
| **FR-VSB-013** | **Volume Condition Node** | Node for volume-based conditions. Display: "When volume {comparator} {value_or_average}". Parameters: (a) **Comparator**: "is above", "is below", "spikes above" (sudden increase), (b) **Reference**: fixed volume number or "X-period average volume" (with period input). Example: "When volume is above 2x 20-period average". One boolean output port. Visual: purple-colored node with bar chart icon. |
| **FR-VSB-014** | **Open Interest (OI) Condition Node** | Node for open interest conditions (applicable to Futures & Options instruments only). Display: "When OI {change_type} by {value_or_percent}". Parameters: (a) **Change type**: "increases", "decreases", "changes by", (b) **Magnitude**: absolute value or percentage, (c) **Period**: compared to previous candle's OI or session start OI. Validate that the bound instrument is an F&O instrument; if not, show a warning: "OI conditions only apply to Futures & Options instruments." One boolean output port. Visual: teal-colored node with OI icon. |
| **FR-VSB-015** | **Candle Pattern Node** | Node for candlestick pattern recognition. Display: "When {pattern} pattern detected". Parameters: (a) **Pattern**: dropdown with supported patterns: Hammer, Inverted Hammer, Doji, Bullish Engulfing, Bearish Engulfing, Morning Star, Evening Star, Three White Soldiers, Three Black Crows, Piercing Line, Dark Cloud Cover, Spinning Top. (b) **Confirmation**: optional checkbox "Wait for next candle close to confirm". Pattern detection is performed on the candle interval selected for the strategy. One boolean output port. Visual: yellow-colored node with candle icon. |
| **FR-VSB-016** | **Custom Expression Node** | Advanced node allowing a custom boolean expression using a simplified formula syntax. Example: `RSI(14) < 30 AND Close > VWAP AND Volume > 100000`. Provides a text input field with syntax highlighting and autocomplete for available functions and indicators. Validates the expression syntax on blur. One boolean output port. Visual: dark-colored node with "fx" icon. |

### 3.3 Node Types - Logic Gates

Nodes that combine multiple conditions using boolean logic.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-020** | **AND Gate Node** | Logic gate that outputs TRUE only when ALL connected input conditions are TRUE simultaneously. Accepts 2 or more input connections. Display: "AND" with the number of connected inputs shown (e.g., "AND (3 inputs)"). Visual: diamond-shaped gray node with "AND" label. If any input is not connected, show a warning: "AND gate has unconnected input ports." |
| **FR-VSB-021** | **OR Gate Node** | Logic gate that outputs TRUE when ANY connected input condition is TRUE. Accepts 2 or more input connections. Display: "OR" with connected input count. Visual: diamond-shaped gray node with "OR" label. Useful for creating strategies with multiple alternative entry signals. |
| **FR-VSB-022** | **NOT Gate Node** | Logic gate that inverts the boolean value of its single input. Accepts exactly one input connection. Outputs TRUE when the input is FALSE, and vice versa. Display: "NOT" with the inversion symbol. Visual: small triangle-shaped gray node with "NOT" label. Useful for creating conditions like "When price is NOT above SMA(20)". |
| **FR-VSB-023** | **Nested Logic** | Logic gates can be chained (output of one gate feeds into another). This allows complex nested conditions like "(A AND B) OR (C AND D)". The canvas must support this without restrictions. Validate that no circular connections exist (a gate's output cannot feed back into its own input chain). |

### 3.4 Node Types - Action Nodes

Nodes that define what the strategy does when conditions are met.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-030** | **Buy/Sell Action Node** | Node that places an order when triggered. Parameters: (a) **Side**: Buy or Sell (toggle), (b) **Quantity**: fixed number or "% of capital" (e.g., 100% means use all allocated capital), (c) **Order type**: Market (MKT), Limit (LMT), Stop-Limit (SL), Stop-Market (SL-M), (d) **Limit price**: only for LMT/SL orders — can be fixed or relative (e.g., "LTP - 5 points"), (e) **Product type**: CNC (delivery), MIS (intraday), defaults to strategy's product type setting. One input port (trigger). Visual: large green node for Buy, large red node for Sell, with order details displayed on the node face. |
| **FR-VSB-031** | **Exit Position Node** | Node that closes the current open position. Parameters: (a) **Quantity**: "Full" (close entire position) or "Partial" (close specified quantity), (b) **Order type**: Market or Limit. One input port. Can only execute if a position exists (otherwise, no action). Visual: gray node with "Exit" label and a door icon. |
| **FR-VSB-032** | **Set Stop-Loss Node** | Node that sets or updates the stop-loss for the current position. Parameters: (a) **Stop-loss type**: Fixed price, Points below entry (e.g., 50 points), Percentage below entry (e.g., 2%), ATR-based (e.g., 2x ATR(14) below entry). The stop-loss is placed as a pending order at the broker. If the stop-loss is already set, this node updates it. One input port. Visual: red-outlined node with "SL" label. |
| **FR-VSB-033** | **Set Target Node** | Node that sets or updates the target (take-profit) for the current position. Parameters: (a) **Target type**: Fixed price, Points above entry, Percentage above entry, Risk-reward ratio (e.g., 2:1 relative to stop-loss). One input port. Visual: green-outlined node with "TP" label. |
| **FR-VSB-034** | **Trailing Stop-Loss Node** | Node that activates a trailing stop-loss on the current position. Parameters: (a) **Trail type**: Fixed points (e.g., trail by 20 points), Percentage (e.g., trail by 1%), ATR-based (e.g., trail by 1.5x ATR(14)). (b) **Activation**: immediate on position entry, or after price moves X points in favor. The trailing stop adjusts the stop-loss order upward (for long) or downward (for short) as the price moves in favor, but never moves against the position. One input port. Visual: red-outlined node with "TSL" label and a trailing line icon. |
| **FR-VSB-035** | **Alert/Notification Node** | Node that sends a notification instead of (or in addition to) placing an order. Parameters: (a) **Message**: text template with variable placeholders (e.g., "RSI crossed below 30. LTP: {ltp}"), (b) **Channel**: in-app notification, optional email/SMS in future. One input port. Useful for signal-only strategies. Visual: blue node with bell icon. |

### 3.5 Node Types - Exit Conditions

Nodes that define when the strategy should exit a position.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-040** | **Target Hit Exit Node** | Automatically exits the position when unrealized P&L reaches the specified target. Parameters: (a) **Target value**: absolute rupees or percentage of entry. Connected to Exit Position action node. Visual: green node with target icon. |
| **FR-VSB-041** | **Stop-Loss Hit Exit Node** | Automatically exits the position when unrealized P&L reaches the specified loss limit. Parameters: (a) **Stop-loss value**: absolute rupees or percentage of entry. Visual: red node with stop icon. |
| **FR-VSB-042** | **Time-Based Exit Node** | Exits the position at a specified time. Parameters: (a) **Exit time**: HH:MM in IST (e.g., 15:15 for intraday square-off before market close), (b) **Order type**: Market (recommended for time-based exits). Common default: 3:15 PM for intraday strategies. Visual: orange node with clock + exit icon. |
| **FR-VSB-043** | **Reverse Signal Exit Node** | Exits the current position when the opposite entry signal fires. This node connects to the entry condition flow and monitors for the inverse condition. For example, if the entry was "RSI crosses below 30" (buy signal), the reverse signal is "RSI crosses above 70" (sell signal). The user connects this node to the appropriate condition nodes. Visual: gray node with reverse arrow icon. |
| **FR-VSB-044** | **Max Loss Per Day Exit Node** | Stops the strategy for the rest of the day if the cumulative daily P&L reaches a specified loss limit. Parameters: (a) **Max loss**: absolute rupees (e.g., -₹5,000). When triggered, the strategy closes all positions and stops executing. Visual: red node with shield icon. |
| **FR-VSB-045** | **Max Trades Per Day Exit Node** | Stops the strategy after executing a specified number of trades in the day. Parameters: (a) **Max trades**: integer (e.g., 5). Prevents over-trading. Visual: orange node with counter icon. |

### 3.6 Node Configuration

How users configure individual nodes after placing them on the canvas.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-050** | **Config Panel Activation** | Clicking (single-click) on a node selects it and highlights it with a blue border. Double-clicking on a node opens the configuration panel in the right sidebar. Alternatively, clicking once and pressing Enter also opens the config panel. When the config panel is open, the selected node is highlighted on the canvas and other nodes are dimmed. |
| **FR-VSB-051** | **Config Panel Contents** | The configuration panel for each node displays: (1) Node type and name at the top (editable custom name), (2) All configurable parameters as form fields with: field label, input control (number input, dropdown, toggle, text), default value pre-filled, description/help text below each field, validation state (green checkmark or red error), (3) A "Preview" section showing the human-readable summary (e.g., "When RSI(14) crosses below 30"), (4) "Apply" button to save changes, "Reset" button to restore defaults. Parameter changes are applied immediately on change (no explicit Apply needed) but an Apply button confirms and closes the panel. |
| **FR-VSB-052** | **Optimizable Parameters** | Each numeric parameter in the config panel has an "Optimize" toggle (checkbox or switch). When toggled on, the parameter shows additional fields: Min value, Max value, Step size. These define the range for backtesting parameter sweep. Example: Fast SMA Period: optimize from 5 to 50, step 5, generates 10 variations. Optimizable parameters are visually indicated on the node itself with a small gear icon. This data is stored in the visual definition JSON and used by the Backtest Engine's optimization feature. |

### 3.7 Connections

How nodes are connected to form strategy logic flow.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-060** | **Creating Connections** | Each node has input ports (left side) and output ports (right side), displayed as small circles. To create a connection, the user clicks and drags from an output port to an input port. During dragging, a temporary connection line follows the cursor. The line should be a smooth Bezier curve, not a straight line. Connection lines are gray by default and animate in the direction of data flow (subtle moving dashes or dots). Released drag on empty canvas cancels the connection. |
| **FR-VSB-061** | **Connection Types** | Two types of connections: (a) **Condition Flow** (boolean): carries TRUE/FALSE values from condition nodes through logic gates to action triggers. Displayed as a solid line. (b) **Data Flow** (numeric): carries indicator values or price data between nodes. Displayed as a dashed line. The system infers the connection type from the port types. Output ports are typed: boolean ports are circular, data ports are diamond-shaped. Only compatible ports can be connected (boolean to boolean, data to data). |
| **FR-VSB-062** | **Valid Drop Target Highlighting** | When the user is dragging a connection from an output port, all valid input ports on other nodes highlight (glow green). Invalid ports (wrong type, already connected single-input port, or same node) are dimmed. This provides immediate visual feedback about which connections are possible. |
| **FR-VSB-063** | **Deleting Connections** | To delete a connection, the user clicks on the connection line to select it (the line highlights and thickens). Then press Delete/Backspace key to remove it. Alternatively, right-click on a connection line for a context menu with "Delete Connection" option. Deleting a connection removes the visual line and the logical link between the two nodes. |
| **FR-VSB-064** | **Connection Labels** | Connections from logic gates to action nodes can optionally display a label on the line. For example, an AND gate might label its output "Entry Signal". Labels are editable by double-clicking the connection line. Labels help document complex strategies. |
| **FR-VSB-065** | **Re-routing Connections** | Users can drag a connection's midpoint to create a bend, allowing manual routing around other nodes for visual clarity. Connection lines support up to 3 manual waypoints. |

### 3.8 Validation

Rules that must pass before a strategy can be saved, backtested, or deployed.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-070** | **Entry Condition Required** | The strategy must have at least one entry condition node (indicator, price, time, volume, OI, or candle pattern) connected to the logic/action flow. If missing, show validation error: "Strategy must have at least one entry condition." The error message appears in the validation bar at the bottom and the relevant area of the canvas is highlighted. |
| **FR-VSB-071** | **Exit Condition or Stop-Loss Required** | The strategy must have at least one exit condition (target hit, stop-loss hit, time-based, or reverse signal) OR a Set Stop-Loss action node. If missing, show validation error: "Strategy must have at least one exit condition or stop-loss to manage risk." This is a hard requirement that blocks saving and backtesting. |
| **FR-VSB-072** | **Required Parameters Filled** | All required parameters in all nodes must have valid values. Check: numeric fields within min/max range, required dropdowns have a selection, time fields are valid times within market hours. For each node with missing/invalid parameters, show a red exclamation badge on the node and list the specific parameter errors. |
| **FR-VSB-073** | **Inline Validation Display** | Validation errors are displayed directly on the affected nodes. A red exclamation icon appears on the node's top-right corner. Hovering over the icon shows the specific error message(s) in a tooltip. Additionally, all validation errors are listed in the validation bar at the bottom of the canvas (scrollable if many errors). Clicking an error in the validation bar centers the canvas on the affected node. |
| **FR-VSB-074** | **Save/Backtest Gating** | The "Save", "Backtest", "Paper Trade", and "Go Live" buttons are disabled and grayed out when validation errors exist. A tooltip on the disabled button explains: "Fix {N} validation error(s) to enable this action." Only warnings (non-blocking) do not prevent saving. Warnings include: "Consider adding a trailing stop-loss for better risk management" (suggestions, not requirements). |
| **FR-VSB-075** | **Circular Dependency Detection** | Validate that no circular connections exist (e.g., Node A output -> Node B input -> Node A input). If detected, highlight the offending connections in red and show error: "Circular connection detected. Remove the loop to proceed." |
| **FR-VSB-076** | **Disconnected Node Warning** | Warn (yellow, non-blocking) if any node is placed on the canvas but not connected to any other node. Message: "Node '{name}' is not connected and will not affect strategy execution." |

### 3.9 Serialization

How the visual strategy definition is stored and converted to executable code.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-080** | **JSON Storage** | The complete visual strategy definition is serialized to a JSON object and stored in the `strategies.visual_definition` column (JSONB type in PostgreSQL). The JSON is saved on every explicit save action and auto-save (draft). The JSON must be self-contained: loading the JSON into the Visual Builder must fully reconstruct the canvas state (all nodes, positions, connections, configurations). |
| **FR-VSB-081** | **JSON Schema** | The JSON schema includes: (a) **nodes**: array of objects, each with `id` (UUID), `type` (enum: indicator_condition, price_condition, time_condition, volume_condition, oi_condition, candle_pattern, and_gate, or_gate, not_gate, buy_sell, exit_position, set_stop_loss, set_target, trailing_stop_loss, target_hit, stop_loss_hit, time_exit, reverse_signal, alert), `position` ({x, y} on canvas), `config` (type-specific parameters object), `name` (user-given name or auto-generated). (b) **connections**: array of objects, each with `id` (UUID), `source_node_id`, `source_port` (port name), `target_node_id`, `target_port`, `type` (condition_flow or data_flow), `waypoints` (array of {x,y} for manual routing). (c) **metadata**: canvas zoom level, viewport position (to restore the user's view). |
| **FR-VSB-082** | **Code Generation** | When a strategy needs to be executed (backtest, paper trade, or live), the visual definition JSON is compiled into TypeScript code. The code generator: (1) Traverses the node graph from entry conditions to actions, (2) Generates the `onCandle()` lifecycle function with condition checks and order calls, (3) Generates `onInit()` with indicator setup, (4) Generates exit condition checks, (5) Uses the same Strategy SDK functions as Code Mode (buy, sell, sma, ema, etc.). The generated code is stored in `strategies.code` for debugging and transparency. Users can view the generated code in a read-only panel ("View Generated Code" button). |
| **FR-VSB-083** | **SDK Compatibility** | The generated TypeScript code uses the exact same Strategy SDK API as the Code Strategy Editor. This means: same function signatures, same lifecycle hooks, same execution environment. A strategy created visually and the equivalent strategy written in code should behave identically. This enables users to start in Visual mode and switch to Code mode for advanced customization (one-way migration: visual -> code, with warning that visual definition will no longer sync). |
| **FR-VSB-084** | **Version Compatibility** | The JSON schema includes a `schema_version` field (integer). When the schema evolves (new node types, changed parameters), the version is incremented. A migration function converts older schema versions to the latest version when loading. This ensures backward compatibility with previously saved strategies. |

### 3.10 Instrument Selection

How the user selects the instrument (stock, future, option) for the strategy.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-090** | **Single Instrument Binding** | Each strategy is bound to exactly one instrument. The instrument is selected at the top of the Strategy Builder page in a persistent instrument selector bar. All nodes, conditions, and actions operate on this single instrument's data. To trade multiple instruments, the user creates multiple strategies. The instrument selection must be made before any nodes can be configured (nodes that depend on instrument data, like indicators, show "Select an instrument first" if no instrument is bound). |
| **FR-VSB-091** | **Instrument Selector UI** | The instrument selector is a searchable dropdown with typeahead search. Instruments are grouped by: (a) Exchange: NSE, BSE, NFO (NSE Futures & Options), BFO (BSE Futures & Options), MCX, CDS. (b) Type: Equity, Futures, Options, Commodity, Currency. User can type to search by symbol name (e.g., "NIFTY"), trading symbol (e.g., "NIFTY24FEB23500CE"), or underlying name (e.g., "Nifty 50"). Search results show: symbol, exchange, instrument type, expiry date (for derivatives), lot size. Recently used instruments appear at the top of the dropdown. |
| **FR-VSB-092** | **Instrument Info Display** | Once an instrument is selected, display a compact info bar below the selector: (1) Full instrument name (e.g., "NIFTY 24FEB 23500 CE"), (2) Exchange (NSE, NFO, etc.), (3) Lot size (e.g., 50 for Nifty options), (4) Tick size (e.g., 0.05), (5) Current LTP (live, updating), (6) Expiry date (for derivatives). This info helps users verify they selected the correct instrument and know the lot size for quantity configuration. |
| **FR-VSB-093** | **Instrument Change Warning** | If the user changes the instrument after nodes are already configured, show a warning dialog: "Changing the instrument may invalidate some node configurations (e.g., fixed price values). Do you want to proceed?" On confirm, update the instrument and revalidate all nodes. OI condition nodes become invalid if the new instrument is not an F&O instrument. |

---

## 4. Node Palette (Left Sidebar)

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-100** | **Node Palette Organization** | The left sidebar displays all available node types organized in collapsible sections: "Entry Conditions" (6 nodes), "Logic Gates" (3 nodes), "Actions" (5 nodes), "Exit Conditions" (6 nodes). Each node type shows a small icon, name, and a one-line description. Sections are expandable/collapsible. |
| **FR-VSB-101** | **Drag from Palette** | Users drag a node type from the palette onto the canvas to place it. During dragging, show a ghost preview of the node following the cursor. On drop, the node is placed at the drop location (snapped to grid if enabled) and immediately selectable. |
| **FR-VSB-102** | **Palette Search** | A search input at the top of the palette filters node types by name or keyword. Typing "RSI" should surface the Indicator Condition node. Typing "stop" should surface Set Stop-Loss and Stop-Loss Hit Exit nodes. |
| **FR-VSB-103** | **Node Description Tooltip** | Hovering over a node type in the palette for 1 second shows a tooltip with: full description, list of configurable parameters, and a small illustration of how the node works. |

---

## 5. Strategy Templates

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-VSB-110** | **Pre-built Visual Templates** | Provide pre-built visual strategy templates that users can load onto the canvas as a starting point. Templates: (1) SMA Crossover (entry: SMA fast > SMA slow, exit: reverse), (2) RSI Overbought/Oversold (entry: RSI < 30, exit: RSI > 70), (3) Breakout with Stop-Loss (entry: price > N-period high, exit: trailing SL), (4) VWAP Intraday (entry: price crosses VWAP, exit: time-based 3:15 PM). |
| **FR-VSB-111** | **Template Loader** | A "Templates" button in the toolbar opens a dialog showing available templates with preview images and descriptions. Selecting a template replaces the current canvas content (with confirmation if canvas is not empty). All nodes and connections from the template are loaded with default parameter values that the user can customize. |

---

## 6. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-VSB-001** | **Canvas Performance** | The canvas must support at least 50 nodes and 100 connections without frame rate dropping below 30fps during pan/zoom operations. Use virtualization for off-screen nodes (don't render nodes outside the viewport). |
| **NFR-VSB-002** | **Library** | Use React Flow (reactflow.dev) as the underlying canvas library. React Flow provides built-in pan/zoom, node rendering, connection handling, and mini-map components. Customize node appearances with custom React components. |
| **NFR-VSB-003** | **Persistence** | Auto-save the canvas state to localStorage every 10 seconds as a crash recovery measure. On page reload, check for unsaved changes in localStorage and offer to restore. |

---

## 7. Dependencies

| Dependency | Description |
|------------|-------------|
| React Flow | Canvas library for node-based UIs |
| Strategy SDK | Target API for code generation |
| Instrument Master | API for instrument search and metadata |
| Strategy Engine | Compiles and executes generated code |
| PostgreSQL | Stores visual_definition JSON in strategies table |

---

## 8. Open Questions

1. Should users be able to create custom composite nodes (sub-graphs that encapsulate a group of nodes)?
2. Should the Visual Builder support multi-timeframe conditions (e.g., daily SMA on a 5-minute strategy)?
3. Should there be a "simulation" mode on the canvas that visually shows data flowing through nodes for educational purposes?
4. Maximum number of nodes per strategy for performance reasons?
