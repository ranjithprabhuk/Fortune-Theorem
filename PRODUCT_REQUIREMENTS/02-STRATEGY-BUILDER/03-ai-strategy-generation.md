# AI Strategy Generation Requirements

> **Module:** Strategy Builder
> **Page:** AI Strategy Generation (Claude CLI Integration)
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P1 (High Priority Feature)

---

## 1. Overview

The AI Strategy Generation feature enables users to create trading strategies by describing them in natural language. It integrates with Claude CLI (Anthropic's command-line interface for Claude) to generate valid TypeScript strategy code from plain English descriptions. Users can iterate on generated strategies through a conversational interface, refining and adding features incrementally. The generated code uses the same Strategy SDK as manually written code, ensuring full compatibility with backtesting, paper trading, and live deployment.

---

## 2. Page Layout

```
+------------------------------------------------------------------+
| Tabs: [ Visual ] [ Code ] [ AI ]                                 |
+------------------------------------------------------------------+
| Conversation Panel (~40%)       | Code Preview Panel (~60%)      |
|                                 |                                |
| Example prompts (clickable):    | Generated code appears here    |
| - "Buy when RSI < 30..."       | with syntax highlighting       |
| - "MACD crossover for NIFTY"   |                                |
| - "Supertrend intraday..."     | (Monaco Editor, read-only      |
|                                 |  until accepted)               |
| User: "Create a strategy       |                                |
|  that buys when..."            | Diff view: highlights new/     |
|                                 | changed code in green          |
| Claude: "Here's a strategy..." |                                |
|                                 |                                |
| [Message input box]            | [Accept] [Edit in Code Tab]   |
| [Generate] [Clear]             | [Regenerate]                  |
+------------------------------------------------------------------+
| Instrument: NIFTY FUT | Status: Ready | Session: New             |
+------------------------------------------------------------------+
```

---

## 3. Functional Requirements

### 3.1 User Flow

The end-to-end flow for generating a strategy with AI.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-AIS-001** | **AI Tab in Strategy Builder** | The Strategy Builder page has three tabs at the top: "Visual", "Code", and "AI". Clicking the "AI" tab opens the AI Strategy Generation interface. The tab is always visible and accessible regardless of the current strategy's type. If the strategy already has code (from Visual or Code mode), switching to the AI tab loads that code as context for iteration. The AI tab has a distinct icon (sparkle/wand icon) to differentiate it from the other tabs. |
| **FR-AIS-002** | **Natural Language Input Area** | The left panel contains a text input area where the user describes their strategy in plain English. The input is a multi-line text box (minimum 3 lines, expandable to 10 lines) with placeholder text: "Describe your trading strategy in plain English...". The input supports line breaks (Shift+Enter for new line, Enter to send). Character limit: 2000 characters per message. Display remaining character count when approaching the limit (below 200 characters remaining). |
| **FR-AIS-003** | **Example Prompt Suggestions** | When the conversation is empty (new session), display 4-6 clickable example prompts above the input area. Each example is a card with the full prompt text. Clicking an example populates the input area with that text (does not auto-send). Examples: (1) "Buy when RSI goes below 30 and sell when it goes above 70 with 2% stop loss on 5-minute candles", (2) "Create a momentum strategy using MACD crossover for NIFTY futures with trailing stop loss", (3) "Supertrend-based intraday strategy that exits all positions by 3:15 PM", (4) "Mean reversion strategy using Bollinger Bands with position sizing at 50% of capital", (5) "Stochastic crossover strategy with volume confirmation and max 3 trades per day", (6) "Buy at VWAP support with ATR-based stop loss and 2:1 risk-reward target". Examples disappear after the first message is sent. |
| **FR-AIS-004** | **Generate Button and Submission** | A prominent "Generate" button below the input area sends the user's prompt to Claude CLI for processing. The button is disabled when the input is empty. While generating, the button changes to "Generating..." with a spinner animation and is disabled to prevent double-submission. Keyboard shortcut: Ctrl+Enter (Cmd+Enter on Mac) also submits. If the input is empty and the user presses Generate, briefly shake the input box and show a tooltip: "Enter a strategy description first." |
| **FR-AIS-005** | **Generated Code Display** | After Claude generates a response, the strategy code appears in the right panel in a Monaco Editor instance configured as read-only (with syntax highlighting but no editing). If this is the first generation, all code is shown with a green left-margin highlight (indicating new code). If this is an iteration (modifying existing code), show a diff view: green highlights for added lines, red highlights for removed lines, unchanged lines shown normally. The code preview panel has a header showing: "Generated Code" and the timestamp of generation. |
| **FR-AIS-006** | **Iterative Refinement** | After the first generation, the user can send follow-up messages to refine the strategy. Examples: "Add a time-based exit at 3:15 PM", "Change the stop loss from 2% to 1.5%", "Add volume confirmation to the entry condition", "Make the RSI period a configurable parameter". Each follow-up sends the entire conversation history plus the current code to Claude, enabling context-aware modifications. Claude responds with updated code and an explanation of changes. The conversation panel shows the full back-and-forth history (scrollable). |
| **FR-AIS-007** | **Accept Generated Code** | An "Accept" button in the code preview panel saves the generated code as the strategy's code (writes to `strategies.code` in the database). After accepting: (1) the strategy type is set to 'ai' (or 'code' with ai_generated flag), (2) the user is navigated to the Code tab where they can further edit, (3) the AI conversation is saved and linked to this strategy version, (4) a success toast notification: "Strategy code accepted and saved." If the strategy previously had visual definition, warn: "Accepting AI-generated code will disconnect the visual builder. The strategy will only be editable in Code mode." |
| **FR-AIS-008** | **Edit in Code Tab** | An "Edit in Code Tab" button copies the generated code to the Code Editor tab and switches to it, but does NOT save. This allows the user to manually edit the AI-generated code before saving. The code is loaded as unsaved changes in the editor. Useful when the AI gets close but the user wants manual fine-tuning. |
| **FR-AIS-009** | **Regenerate** | A "Regenerate" button in the code preview panel re-sends the last user message to Claude to get a different response. Useful when the first generation isn't satisfactory. The previous generation is replaced in the conversation (or shown as an alternative). Rate-limited: maximum 3 regenerations per message. After 3 attempts, suggest: "Try rephrasing your description for better results." |

### 3.2 Claude CLI Integration

Technical details of how the platform communicates with Claude CLI.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-AIS-010** | **Claude CLI Invocation** | Invoke Claude CLI as a child process from the backend (Node.js): `claude --prompt "{system_prompt}\n\nUser: {user_message}" --output-format text`. The backend spawns the CLI process, captures stdout, and streams the response back to the frontend. The Claude CLI binary path is configurable in environment variables: `CLAUDE_CLI_PATH` (default: looks in system PATH). If the Claude CLI uses a session/API key, it must be configured via `CLAUDE_API_KEY` environment variable or the CLI's native authentication mechanism. |
| **FR-AIS-011** | **Streaming Output** | Stream Claude's response in real-time to the frontend as it generates. Implementation: the backend reads from the CLI process's stdout in chunks and forwards each chunk to the frontend via WebSocket (or Server-Sent Events). The frontend renders the response incrementally: the explanation text streams first, then the code block renders as it appears. A typing indicator ("Claude is thinking...") shows before the first chunk arrives. Streaming provides better UX than waiting for the full response. If streaming is not possible with the CLI, show a progress indicator with estimated time. |
| **FR-AIS-012** | **System Prompt Construction** | The system prompt sent to Claude includes comprehensive context to ensure high-quality code generation. Contents: (1) **Role**: "You are an expert algorithmic trading strategy developer for the Fortune Theorem platform.", (2) **Strategy SDK API Documentation**: Complete reference of all SDK functions with signatures, parameter types, return types, and usage examples (from FR-CSE-010 through FR-CSE-056), (3) **Available Indicators**: List of all built-in indicators with parameters and example usage, (4) **Strategy Lifecycle Hooks**: Documentation of onInit, onCandle, onTick, onOrderUpdate, onStop with when each is called, (5) **Configurable Parameter Syntax**: How to define the `params` export with types, defaults, and constraints, (6) **Selected Instrument Details**: The bound instrument's name, exchange, lot size, tick size, instrument type, (7) **Current Strategy Code**: If iterating, the full current code is included so Claude can modify it, (8) **Exchange Rules**: Indian market hours (9:15 AM - 3:30 PM IST), lot sizes, tick sizes, product types (CNC/MIS), (9) **Code Style Requirements**: Must use TypeScript, must include error handling, must include logging, must use configurable parameters (not hardcoded), must include at least one exit condition. System prompt size: approximately 3000-5000 tokens. |
| **FR-AIS-013** | **Valid TypeScript Output** | Claude must generate valid TypeScript code that compiles against the Strategy SDK type definitions without errors. The system prompt instructs Claude to: (1) import from 'sdk' only, (2) use proper TypeScript types, (3) implement required lifecycle hooks, (4) handle null/undefined cases. After generation, the backend performs a TypeScript compilation check using the SDK `.d.ts` types. If compilation fails, the error is shown inline in the code preview with red underlines, and the user is prompted to ask Claude to fix the errors (a pre-filled message: "The generated code has TypeScript errors. Please fix: {error_messages}"). |
| **FR-AIS-014** | **Configurable Parameters Requirement** | The system prompt instructs Claude to always extract numeric values and thresholds as configurable parameters (exported in the `params` object) rather than hardcoding them in the logic. Examples: RSI period, SMA periods, stop-loss percentage, quantity, time exit value. This ensures that the generated strategy can be optimized through backtesting parameter sweeps. If Claude generates code with hardcoded values (detected by static analysis: numeric literals in condition checks), show a suggestion: "Consider making {value} a configurable parameter for easier optimization." |
| **FR-AIS-015** | **Error Handling and Logging Requirement** | The system prompt instructs Claude to include: (1) try-catch blocks around order execution calls, (2) `this.log()` calls for every significant action (entry signal detected, order placed, position exited, stop-loss hit), (3) null checks on position before accessing position properties, (4) market hours check before placing orders. If the generated code lacks error handling (no try-catch detected), show a warning: "Generated code lacks error handling. Consider asking Claude to add try-catch blocks around order calls." |
| **FR-AIS-016** | **Response Formatting** | The system prompt instructs Claude to structure its response as: (1) A brief explanation of the strategy logic (2-3 sentences), (2) The complete TypeScript code in a code block, (3) A list of configurable parameters with their defaults and recommended ranges, (4) Any caveats or suggestions for improvement. The frontend parses this structured response: explanation goes to the conversation panel, code goes to the preview panel, parameters populate the parameter panel. |

### 3.3 Guardrails

Safety and validation measures for AI-generated code.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-AIS-020** | **TypeScript Compilation Validation** | After Claude generates code, the backend performs a TypeScript compilation check before presenting it to the user. The check uses the TypeScript compiler API with the Strategy SDK type definitions loaded. If compilation succeeds, the code is presented with a green checkmark badge: "Code compiles successfully." If compilation fails, the code is still presented (for transparency) but with error highlights and a yellow warning badge: "Code has {N} TypeScript error(s). Review before accepting." Compilation errors are shown as red underlines in the Monaco preview with error messages on hover. |
| **FR-AIS-021** | **Security Scan** | Before presenting generated code to the user, scan it for prohibited patterns: (1) `require(` or `import(` (dynamic imports), (2) `fetch(`, `XMLHttpRequest`, `WebSocket` (network access), (3) `fs.`, `path.`, `child_process` (filesystem/process access), (4) `eval(`, `Function(` (dynamic code execution), (5) `process.`, `global.`, `window.`, `document.` (global access). If any prohibited pattern is found, strip the offending lines and show a warning: "Some generated code was removed because it attempted to access restricted resources. AI-generated code can only use Strategy SDK functions." Log the incident for security monitoring. |
| **FR-AIS-022** | **Risk Management Warning** | After code generation, analyze the strategy for risk management features. Check for: (1) Stop-loss: does the code call `setStopLoss()` or implement a conditional exit on loss? (2) Exit condition: does the code have any exit logic (exitPosition, sell after buy, time-based exit)? (3) Position size limit: does the code check position size before entering? If any of these are missing, display a prominent yellow warning box: "Warning: This strategy is missing a stop-loss / exit condition / position size limit. Trading without risk management can lead to significant losses. Consider asking Claude to add these features." The warning is informational and does not block acceptance. |
| **FR-AIS-023** | **Context Size Management** | Monitor the total token count of the system prompt + conversation history + current code. If the total approaches Claude CLI's context limit (varies by model, typically 100K-200K tokens), truncate the oldest conversation messages (keep the system prompt, current code, and most recent 5 messages). Show a notification: "Conversation history truncated due to length. Older messages have been summarized." Alternatively, summarize old messages instead of truncating: replace multiple old messages with a one-paragraph summary generated by Claude. |
| **FR-AIS-024** | **Rate Limiting** | Enforce rate limits on AI generation requests to prevent abuse and manage costs. Limits: (1) Maximum 10 generation requests per minute per user, (2) Maximum 100 generation requests per hour per user, (3) Maximum 500 generation requests per day per user. When a limit is reached, display: "Generation limit reached. Please wait {time} before trying again." Rate limit state is tracked per user in Redis or in-memory with TTL. The limits apply to both new generations and regenerations. |
| **FR-AIS-025** | **Cost Tracking** | Track the token usage (input + output) for each AI generation request. Store in `ai_conversations` table: `input_tokens`, `output_tokens`, `model_used`. Display cumulative usage to the user: "Today's AI usage: {N} requests, ~{tokens}K tokens." This is informational for now; billing integration is a future feature. |

### 3.4 Conversation Persistence

Storing and resuming AI generation sessions.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-AIS-030** | **Conversation as Session** | Each AI strategy generation session is modeled as a conversation with multiple messages. A new conversation starts when the user opens the AI tab with no existing conversation for this strategy, or explicitly clicks "New Conversation". Each message in the conversation has: `role` ('user' or 'assistant'), `content` (the message text), `timestamp`, `code_snapshot` (the code state after this message, if applicable). |
| **FR-AIS-031** | **Database Storage** | Conversations are stored in the `ai_conversations` table with schema: `id` (UUID, PK), `strategy_id` (FK to strategies), `user_id` (FK to users), `messages` (JSONB array of message objects), `created_at` (timestamp), `updated_at` (timestamp), `status` ('active', 'completed', 'abandoned'), `total_input_tokens` (integer), `total_output_tokens` (integer), `model_used` (string). Each strategy can have multiple conversations (historical sessions). Only one conversation can be 'active' per strategy at a time. |
| **FR-AIS-032** | **Resume Previous Conversation** | When the user opens the AI tab for a strategy that has an active conversation, the previous conversation is loaded and displayed. All previous messages appear in the conversation panel. The user can continue the conversation by sending new messages. A "Previous Sessions" dropdown allows viewing and resuming older (completed) conversations. Resuming an older conversation makes it active and deactivates the current one. |
| **FR-AIS-033** | **Full Context in Follow-ups** | When the user sends a follow-up message, the system constructs the prompt by including: (1) The system prompt (FR-AIS-012), (2) All previous messages in the conversation (user and assistant alternating), (3) The current state of the code (after the last generation or manual edit), (4) The new user message. This ensures Claude has full context of the conversation and can make coherent iterative modifications. If context size exceeds limits, apply truncation per FR-AIS-023. |
| **FR-AIS-034** | **Conversation Cleanup** | Conversations in 'active' status with no new messages for 7 days are automatically marked as 'abandoned'. Conversations older than 90 days are eligible for deletion (soft delete). The user can manually delete any conversation from the Previous Sessions dropdown. Deleting a conversation does not affect the strategy code (code was already accepted/saved separately). |
| **FR-AIS-035** | **Export Conversation** | Users can export a conversation as a text or markdown file for reference. The export includes all messages (user and assistant) with timestamps and the final generated code. Accessible via a "Export Chat" button in the conversation panel header. |

### 3.5 Error Handling

Handling failures in the AI generation pipeline.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-AIS-040** | **Claude CLI Not Found** | If the Claude CLI binary is not found at the configured path or not installed on the system, display an informative error state in the AI tab: "Claude CLI is not installed or not found. To use AI strategy generation, install Claude CLI: [Installation Instructions Link]. Configure the path in Settings > AI Configuration." Provide a direct link to Anthropic's Claude CLI installation documentation. The AI tab remains accessible but the Generate button is disabled with a tooltip explaining the issue. |
| **FR-AIS-041** | **Claude CLI Execution Failure** | If Claude CLI starts but fails during execution (non-zero exit code, stderr output), display the error message to the user: "AI generation failed: {error_message}. [Retry]". Common failures: (1) Authentication error: "Claude CLI authentication failed. Check your API key in Settings." (2) Network error: "Could not connect to Claude API. Check your internet connection." (3) Model unavailable: "The AI model is temporarily unavailable. Please try again later." The Retry button re-sends the exact same prompt. Log the error to `system_logs` with the full stderr output for debugging. |
| **FR-AIS-042** | **Syntax Errors in Generated Code** | If the generated code has TypeScript syntax errors (detected during compilation check in FR-AIS-020), display the errors inline in the code preview using red underlines with error messages on hover. Additionally, show a suggestion button: "Ask Claude to fix these errors". Clicking this button automatically sends a follow-up message: "The generated code has the following TypeScript errors. Please fix them:\n{error_list}". This creates a self-healing loop where Claude can correct its own mistakes. Maximum 2 automatic fix attempts; after that, suggest the user modify the description or switch to manual coding. |
| **FR-AIS-043** | **Generation Timeout** | If Claude CLI does not produce any output within 60 seconds of invocation, terminate the process and display: "AI generation timed out. This usually happens with very complex requests. [Retry] or try simplifying your description." The timeout is configurable via environment variable `AI_GENERATION_TIMEOUT_MS` (default: 60000). During the wait, show a progress indicator with elapsed time: "Generating... (15s)". If streaming is active and partial output was received, display what was received with a note: "Generation was interrupted. Partial output shown." |
| **FR-AIS-044** | **Empty or Unusable Response** | If Claude returns a response that does not contain any code block (no TypeScript code detected between triple backticks), display: "Claude's response did not contain strategy code. This may happen if the description is unclear. Please try rephrasing your strategy description." Show Claude's text response in the conversation panel for context. Suggest the user try one of the example prompts. |
| **FR-AIS-045** | **Graceful Degradation** | If the AI feature is completely unavailable (Claude CLI not installed, no API key, persistent errors), the rest of the Strategy Builder (Visual and Code tabs) must continue to function normally. The AI tab shows a disabled state but does not affect other functionality. No error popups or blocking modals from the AI feature should interfere with Visual/Code editing. |

### 3.6 AI Configuration

Settings for customizing the AI generation behavior.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-AIS-050** | **Model Selection** | In Settings > AI Configuration, allow the user to select which Claude model to use for strategy generation. Options depend on available models via Claude CLI (e.g., claude-sonnet, claude-opus). Default: the fastest model that produces good code quality. Display estimated generation speed and capability for each model. The selection is stored in user preferences. |
| **FR-AIS-051** | **Custom System Prompt Additions** | Advanced users can add custom instructions to the system prompt via Settings > AI Configuration. Text area labeled: "Additional instructions for AI (appended to system prompt)". Example uses: "Always use MIS product type", "Never use market orders, always use limit orders", "Include max loss per day check of ₹5000". Maximum 500 characters. These instructions are appended to the standard system prompt. |
| **FR-AIS-052** | **Temperature Control** | Allow advanced users to adjust the Claude "temperature" parameter (creativity vs. determinism). Slider from 0.0 (very deterministic, same input produces same output) to 1.0 (more creative/varied). Default: 0.3 (low temperature for code generation, where precision matters). Displayed in Settings > AI Configuration with an explanation: "Lower values produce more consistent code. Higher values produce more varied approaches." |

---

## 4. Non-Functional Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **NFR-AIS-001** | **Generation Latency** | First token of Claude's response should appear within 5 seconds of submitting a request (with streaming). Full response for a typical strategy (50-100 lines of code) should complete within 30 seconds. |
| **NFR-AIS-002** | **Conversation Load Time** | Loading a previous conversation with 20 messages should take less than 1 second (database query + frontend render). |
| **NFR-AIS-003** | **Code Quality** | Generated code should follow consistent style: proper TypeScript types, meaningful variable names, comments explaining logic, proper indentation. The system prompt enforces this, but manual review of generated code is always recommended. |
| **NFR-AIS-004** | **Privacy** | User prompts and generated strategies are sent to Claude API (Anthropic). Users should be informed that their strategy descriptions are processed by an external AI service. Display a one-time disclosure on first use of the AI tab: "Your strategy descriptions are sent to Anthropic's Claude AI for processing. Strategy code is generated by AI and should be reviewed before deployment." |

---

## 5. Dependencies

| Dependency | Description |
|------------|-------------|
| Claude CLI | Anthropic's CLI tool for invoking Claude models |
| Strategy SDK Types | `.d.ts` file included in system prompt for context |
| TypeScript Compiler | In-browser compilation check for generated code |
| WebSocket / SSE | Streaming generated output to frontend |
| PostgreSQL | Stores conversations in ai_conversations table |

---

## 6. Open Questions

1. Should the AI have access to the user's backtest results to suggest improvements? ("Your strategy had a 40% drawdown. Want me to add better risk management?")
2. Should there be a "explain this strategy" mode where Claude explains existing code (written manually or from Visual Builder)?
3. Should the AI be able to generate Visual Builder node configurations in addition to code?
4. Should there be a community template gallery where users share AI-generated strategies?
5. What is the cost model for AI generations? Per-request, monthly quota, or unlimited?
