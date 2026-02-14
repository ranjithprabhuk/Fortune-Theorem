# Strategy Management Requirements

> **Module:** Strategy Builder
> **Page:** Strategy Management (CRUD, Versioning, Organization)
> **Last Updated:** 2026-02-14
> **Status:** Draft
> **Priority:** P0 (Core Feature)

---

## 1. Purpose

Strategy Management provides the centralized system for organizing, versioning, and maintaining trading strategies created via the Visual Builder (02-STRATEGY-BUILDER/01), Code Editor (02-STRATEGY-BUILDER/02), or AI Generation (02-STRATEGY-BUILDER/03) tools. It encompasses the full lifecycle of a strategy from creation through archival: CRUD operations, version history with diffing, free-form tagging, hierarchical folder organization, import/export for portability, built-in templates for quick starts, and a comprehensive detail view that surfaces backtest history and deployment records. All user-facing operations are exposed through a single Strategy List page (`/strategies`) and a Strategy Detail page (`/strategies/:id`), backed by a RESTful API layer over the `strategies`, `strategy_versions`, `strategy_tags`, and `strategy_folders` tables in TimescaleDB.

---

## 2. Strategy Data Model

### 2.1 TypeScript Interfaces

The following TypeScript interfaces define the data model used across the frontend application and API response contracts. These map directly to the database tables defined in `16-DATABASE/01-database-schema.md`.

```typescript
/** Core strategy entity */
interface Strategy {
  id: number;
  name: string;
  description: string | null;
  type: StrategyType;
  code: string | null;
  visual_definition: VisualDefinition | null;
  parameters_schema: ParameterDefinition[] | null;
  parameters_values: Record<string, unknown> | null;

  // Instrument binding
  instrument_token: number | null;
  exchange: Exchange | null;
  tradingsymbol: string | null;

  // Organization
  folder_id: number | null;
  tags: string[];

  // Status
  status: StrategyStatus;
  is_enabled: boolean;

  // Trading config
  capital_allocated: number | null;
  max_positions: number;
  product_type: ProductType;

  // Runtime
  current_mode: TradeMode | null;

  // Metadata
  version: number;
  ai_prompt: string | null;
  last_backtest_pnl: number | null;
  last_backtest_at: string | null;
  last_deployed_at: string | null;
  created_at: string;
  updated_at: string;
}

type StrategyType = 'visual' | 'code' | 'ai';

type StrategyStatus = 'draft' | 'ready' | 'running' | 'stopped' | 'error' | 'archived';

type Exchange = 'NSE' | 'NFO' | 'BSE' | 'MCX' | 'CDS';

type ProductType = 'CNC' | 'MIS' | 'NRML';

type TradeMode = 'paper' | 'live' | 'backtest';

/** ReactFlow node/edge graph for visual strategies */
interface VisualDefinition {
  nodes: VisualNode[];
  edges: VisualEdge[];
  viewport: {
    x: number;
    y: number;
    zoom: number;
  };
}

interface VisualNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

interface VisualEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
}

/** Configurable parameter definition */
interface ParameterDefinition {
  name: string;
  type: 'number' | 'string' | 'boolean' | 'select';
  label: string;
  default: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: { label: string; value: unknown }[];
  description?: string;
}

/** Strategy version snapshot */
interface StrategyVersion {
  id: number;
  strategy_id: number;
  version: number;
  code: string | null;
  visual_definition: VisualDefinition | null;
  parameters_schema: ParameterDefinition[] | null;
  parameters_values: Record<string, unknown> | null;
  change_description: string | null;
  created_at: string;
}

/** Tag entity */
interface StrategyTag {
  id: number;
  name: string;
  color: string;
  usage_count: number;
  created_at: string;
}

/** Folder entity */
interface StrategyFolder {
  id: number;
  name: string;
  description: string | null;
  parent_id: number | null;
  sort_order: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  children?: StrategyFolder[];
  strategy_count?: number;
}

/** Strategy list item (lightweight projection for list views) */
interface StrategyListItem {
  id: number;
  name: string;
  description: string | null;
  type: StrategyType;
  status: StrategyStatus;
  tags: string[];
  folder_id: number | null;
  folder_name: string | null;
  version: number;
  instrument_token: number | null;
  tradingsymbol: string | null;
  exchange: Exchange | null;
  current_mode: TradeMode | null;
  last_backtest_pnl: number | null;
  last_backtest_at: string | null;
  last_deployed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Export payload */
interface StrategyExport {
  export_version: '1.0';
  exported_at: string;
  platform: 'fortune-theorem';
  strategy: {
    name: string;
    description: string | null;
    type: StrategyType;
    code: string | null;
    visual_definition: VisualDefinition | null;
    parameters_schema: ParameterDefinition[] | null;
    parameters_values: Record<string, unknown> | null;
    tags: string[];
    ai_prompt: string | null;
  };
  versions?: StrategyVersion[];
}

/** Import preview result */
interface ImportPreview {
  valid: boolean;
  strategy_name: string;
  strategy_type: StrategyType;
  tags: string[];
  version_count: number;
  warnings: string[];
  errors: string[];
  conflict: ImportConflict | null;
}

type ImportConflict = {
  existing_strategy_id: number;
  existing_strategy_name: string;
  resolution_options: ('skip' | 'overwrite' | 'create_new')[];
};

/** Bulk operation request */
interface BulkOperationRequest {
  strategy_ids: number[];
  operation: 'tag' | 'untag' | 'move' | 'archive' | 'delete' | 'change_status';
  payload: {
    tags?: string[];
    folder_id?: number;
    status?: StrategyStatus;
  };
}

/** Template definition */
interface StrategyTemplate {
  id: string;
  name: string;
  description: string;
  type: StrategyType;
  category: 'momentum' | 'mean-reversion' | 'breakout' | 'options' | 'trend-following';
  code: string | null;
  visual_definition: VisualDefinition | null;
  parameters_schema: ParameterDefinition[] | null;
  parameters_values: Record<string, unknown> | null;
  tags: string[];
  icon: string;
}
```

### 2.2 Data Model Summary

| Entity | Primary Storage | Key Fields | Notes |
|--------|----------------|------------|-------|
| Strategy | `strategies` table | `id`, `name`, `type`, `status`, `code`, `visual_definition`, `version`, `tags`, `folder_id` | Central entity; all other entities reference this |
| Strategy Version | `strategy_versions` table | `id`, `strategy_id`, `version`, `code`, `visual_definition`, `change_description` | Immutable snapshots; cascade-deleted with strategy |
| Strategy Tag | `strategy_tags` table | `id`, `name`, `color` | Shared tag registry; referenced via `strategies.tags` array |
| Strategy Folder | `strategy_folders` table | `id`, `name`, `parent_id`, `sort_order` | Hierarchical tree; max 3 levels deep |
| Template | In-memory / config file | `id`, `name`, `type`, `category`, `code`/`visual_definition` | Built-in templates are static; user templates are strategies in the "Templates" folder |

### 2.3 Visual Strategy Storage

Visual strategies store their full ReactFlow node/edge graph as JSONB in `strategies.visual_definition`. The JSON structure follows this schema:

```json
{
  "nodes": [
    {
      "id": "node_1",
      "type": "indicatorCondition",
      "position": { "x": 100, "y": 200 },
      "data": {
        "indicator": "RSI",
        "params": { "period": 14 },
        "comparator": "crosses_below",
        "value": 30
      }
    }
  ],
  "edges": [
    {
      "id": "edge_1",
      "source": "node_1",
      "target": "node_2",
      "sourceHandle": "output",
      "targetHandle": "input_1"
    }
  ],
  "viewport": { "x": 0, "y": 0, "zoom": 1.0 }
}
```

### 2.4 Code Strategy Storage

Code strategies store the full TypeScript source code as text in `strategies.code`. The code must conform to the Strategy SDK interface defined in `02-STRATEGY-BUILDER/02-code-strategy-editor.md`. AI-generated strategies also store the original natural language prompt in `strategies.ai_prompt` for reference and regeneration.

### 2.5 Metadata: Denormalized Performance Fields

To avoid expensive joins on the list view, the following denormalized fields are maintained on the `strategies` table and updated by background processes:

| Field | Type | Updated When |
|-------|------|-------------|
| `last_backtest_pnl` | `DECIMAL(14,2)` | After any backtest completes for this strategy |
| `last_backtest_at` | `TIMESTAMPTZ` | After any backtest completes for this strategy |
| `last_deployed_at` | `TIMESTAMPTZ` | When strategy is deployed to paper or live trading |

---

## 3. CRUD Operations

### 3.1 Create Strategy

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-001** | **Create from Visual Builder** | When a user creates a new visual strategy, the system creates a `strategies` row with `type = 'visual'`, `status = 'draft'`, and an empty `visual_definition` containing `{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }`. The user is redirected to the Visual Builder canvas at `/strategies/:id`. The `name` field defaults to `"Untitled Strategy"` and is inline-editable in the builder header. The `code` field remains `NULL`. A version 1 record is NOT created until the first explicit save. |
| **FR-SM-002** | **Create from Code Editor** | When a user creates a new code strategy, the system creates a `strategies` row with `type = 'code'`, `status = 'draft'`, and a default code template: `import { Strategy } from 'sdk';\n\nexport default class MyStrategy extends Strategy {\n  onCandle(candle: Candle) {\n    // Your strategy logic here\n  }\n}`. The user is redirected to the Code Editor at `/strategies/:id`. The `visual_definition` field remains `NULL`. |
| **FR-SM-003** | **Create from AI Generation** | When a user creates a strategy via AI Generation, the system creates a `strategies` row with `type = 'ai'`, `status = 'draft'`, and `code = NULL` initially. The `ai_prompt` field stores the original natural language prompt. After the AI generates code and the user clicks "Accept", the generated TypeScript is saved to `strategies.code`, `status` remains `'draft'`, and a version 1 record is created in `strategy_versions`. The full AI conversation is stored in `ai_conversations` with `context_type = 'strategy_review'` and `context_id` referencing the strategy. |
| **FR-SM-004** | **Create from Template** | When a user selects "Use Template" on a built-in or user-saved template, the system clones the template into a new `strategies` row. The `name` is set to `"{Template Name} (Copy)"`. The `type`, `code`, `visual_definition`, `parameters_schema`, and `parameters_values` are copied from the template. The `status` is set to `'draft'`. The `tags` array is copied from the template. The user is redirected to the appropriate editor based on `type`. The new strategy has no version history (version 1 is created on first explicit save). |
| **FR-SM-005** | **Create from Import** | When a user imports a strategy JSON file, the system validates the file against the `StrategyExport` schema, displays an `ImportPreview` dialog showing strategy name, type, tags, version count, warnings, and errors. If the file passes validation, the user clicks "Import" to create a new `strategies` row. If a conflict exists (matching `name` in the same folder), the dialog offers: "Skip" (cancel import), "Overwrite" (replace existing strategy's content), "Create New" (create with `" (Imported)"` suffix appended to name). Imported versions are inserted into `strategy_versions` if the export included version history. |
| **FR-SM-006** | **Auto-Save Drafts** | While a user is editing a strategy in any editor (Visual Builder, Code Editor, or AI tab), the system auto-saves the current state every 30 seconds. Auto-saves update the `strategies` row directly (`code` or `visual_definition`, plus `updated_at`). Auto-saves do NOT create entries in `strategy_versions` (versions are only created on explicit save). Auto-save is indicated by a subtle "Auto-saved at HH:MM:SS" text in the editor header that fades in and out over 2 seconds. If auto-save fails (network error, database error), display a yellow warning icon with tooltip: "Auto-save failed. Your changes are preserved locally." Local changes are held in the Zustand store and retried on the next auto-save cycle. |
| **FR-SM-007** | **New Strategy Dialog** | The "New Strategy" button in the strategy list header opens a dialog with four options presented as clickable cards: (1) **Visual Builder** -- icon: grid/nodes icon, subtitle: "Build with drag-and-drop nodes", (2) **Code Editor** -- icon: code brackets icon, subtitle: "Write TypeScript strategy code", (3) **AI Generation** -- icon: sparkle icon, subtitle: "Describe your strategy in plain English", (4) **From Template** -- icon: template/copy icon, subtitle: "Start from a pre-built template". Each card is 200px wide with a hover effect (border highlight in primary color). Clicking a card either creates the strategy immediately (options 1-3) or opens the Template Picker sub-dialog (option 4). The dialog has a "Cancel" button that closes it without action. |
| **FR-SM-008** | **Strategy Name Validation** | Strategy names must satisfy: (a) minimum 1 character, maximum 200 characters, (b) cannot be only whitespace, (c) must be unique within the same folder (case-insensitive comparison), (d) allowed characters: alphanumeric, spaces, hyphens, underscores, parentheses, and common punctuation. If validation fails, show an inline error below the name input: `"Strategy name is required"`, `"Name cannot exceed 200 characters"`, or `"A strategy with this name already exists in this folder"`. |
| **FR-SM-009** | **Default Values on Create** | Every new strategy is initialized with the following defaults: `status = 'draft'`, `is_enabled = false`, `version = 0` (incremented to 1 on first explicit save), `max_positions = 1`, `product_type = 'MIS'`, `current_mode = NULL`, `folder_id = NULL` (root "My Strategies" folder), `tags = []`, `capital_allocated = NULL`, `instrument_token = NULL`. |

### 3.2 Read / List Strategies

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-010** | **Strategy List Page** | The strategy list page is accessible at route `/strategies`. It displays all non-archived strategies by default. The page header contains: (a) page title "Strategies" with strategy count badge, (b) "New Strategy" primary button (opens FR-SM-007 dialog), (c) search input field, (d) filter dropdown button, (e) sort dropdown, (f) view toggle (table/grid). The page layout uses the standard application shell with the sidebar navigation. |
| **FR-SM-011** | **Table View** | The default view renders a shadcn/ui `DataTable` with the following columns: |

**Table View Columns:**

| Column | Width | Content | Sortable |
|--------|-------|---------|----------|
| Checkbox | 40px | Row selection checkbox for bulk operations | No |
| Name | 250px (flex) | Strategy name as a clickable link to `/strategies/:id`. Below the name, show truncated description (max 60 chars) in muted text. | Yes |
| Type | 80px | Icon indicating type: nodes icon for `visual`, code icon for `code`, sparkle icon for `ai`. Tooltip shows full type name. | Yes |
| Status | 100px | Colored badge: `draft` (zinc-500 bg), `ready` (blue-500 bg), `running` (green-500 bg), `stopped` (yellow-500 bg), `error` (red-500 bg), `archived` (zinc-700 bg). | Yes |
| Instrument | 120px | `tradingsymbol` text (e.g., "NIFTY FUT") or "--" if not bound. | No |
| Tags | 160px | Up to 3 tag badges displayed inline with `+N more` overflow indicator. Each badge shows tag name with its assigned color. | No |
| Last Backtest P&L | 120px | Formatted as INR currency (e.g., "+12,450" in green, "-3,200" in red). Shows "--" if no backtest run. | Yes |
| Last Modified | 130px | Relative time (e.g., "2 hours ago", "3 days ago") with full timestamp on hover tooltip. | Yes |
| Folder | 120px | Folder name with folder icon, or "My Strategies" for root-level. | Yes |
| Actions | 60px | Three-dot menu (`...`) with: Edit, Duplicate, Export, Archive, Delete. | No |

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-012** | **Grid View** | An alternative card-based grid view. Each strategy is rendered as a shadcn/ui `Card` (280px wide, ~180px tall) containing: (a) strategy name (bold, truncated to 2 lines), (b) type icon + status badge in the top-right corner, (c) instrument symbol below the name, (d) tags row (max 2 visible + overflow count), (e) last modified date at bottom-left, (f) three-dot action menu at bottom-right, (g) a colored left border indicating status (same colors as table badges). Cards are arranged in a responsive CSS grid with `gap-4` spacing. Minimum columns: 2, maximum: 5 depending on viewport width. |
| **FR-SM-013** | **Search** | A search input with magnifying glass icon in the page header. Searches across `name` and `description` fields (case-insensitive, substring match). Search is debounced at 300ms. The API receives the search term as `?search=term` query parameter. The search uses `ILIKE '%term%'` on the database side. While searching, display a spinner icon inside the input. If no results match, show an empty state: "No strategies found matching '{term}'" with a "Clear search" button. Keyboard shortcut: `/` (forward slash) focuses the search input when no other input is focused. |
| **FR-SM-014** | **Filters** | A filter popover (triggered by "Filter" button with funnel icon) with the following filter controls: |

**Filter Controls:**

| Filter | Control Type | Options | Default |
|--------|-------------|---------|---------|
| Type | Checkbox group | Visual, Code, AI | All selected |
| Status | Checkbox group | Draft, Ready, Running, Stopped, Error, Archived | All except Archived |
| Tags | Multi-select dropdown with search | All existing tags from `strategy_tags` | None (show all) |
| Folder | Tree select dropdown | Folder hierarchy from `strategy_folders` | None (show all) |
| Has Backtest | Toggle | Yes / No / Any | Any |
| Instrument | Search input with autocomplete | All instruments from `instruments` table | None (show all) |

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-015** | **Filter Behavior** | Filters are combined with AND logic (e.g., type = "visual" AND status = "draft" shows only visual drafts). Tag filters support an AND/OR toggle: in AND mode, strategies must have ALL selected tags; in OR mode, strategies must have ANY selected tag. Default tag mode is OR. Active filters are shown as dismissible chips below the search bar (e.g., "Type: Visual x", "Status: Draft x"). A "Clear all filters" link appears when any filter is active. Filter state is persisted in the URL query string (e.g., `?type=visual&status=draft&tags=momentum,intraday&tagMode=or`) so that filtered views are shareable and survive page refresh. |
| **FR-SM-016** | **Sort** | A sort dropdown with the following options: (a) "Name (A-Z)" -- `ORDER BY name ASC`, (b) "Name (Z-A)" -- `ORDER BY name DESC`, (c) "Newest First" -- `ORDER BY created_at DESC` (default), (d) "Oldest First" -- `ORDER BY created_at ASC`, (e) "Recently Modified" -- `ORDER BY updated_at DESC`, (f) "Best Performance" -- `ORDER BY last_backtest_pnl DESC NULLS LAST`, (g) "Worst Performance" -- `ORDER BY last_backtest_pnl ASC NULLS LAST`. The current sort is indicated by a check icon next to the selected option. Sort state is persisted in the URL as `?sort=updated_at&dir=desc`. |
| **FR-SM-017** | **Pagination** | The strategy list is paginated at 20 items per page. Pagination controls appear at the bottom of the list: "Previous" / "Next" buttons with current page indicator ("Page 1 of 5") and total strategy count ("87 strategies"). The API receives `?page=1&limit=20` parameters. The first page loads by default. Navigating to a page scrolls to the top of the list. If the current page becomes empty (e.g., after deleting the last item on page 3), automatically navigate to the previous page. Page state is persisted in the URL as `?page=2`. |
| **FR-SM-018** | **Empty States** | Display contextual empty states: (a) **No strategies at all**: illustration of a strategy flowchart with text "No strategies yet" and a prominent "Create Your First Strategy" button. (b) **No strategies matching filters**: text "No strategies match your filters" with "Clear Filters" button. (c) **No strategies in folder**: text "This folder is empty" with "Move strategies here or create a new one" and a "New Strategy" button. |

### 3.3 Update Strategy

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-020** | **Inline Edit Name** | Strategy name is editable inline in both the list view (double-click on name cell) and the detail view header (click on name text, which transforms into an input field). On blur or Enter, the name is validated (FR-SM-008) and saved via `PUT /api/strategies/:id` with `{ name: "new name" }`. On Escape, the edit is cancelled and reverted to the previous value. While saving, show a brief spinner next to the name. |
| **FR-SM-021** | **Inline Edit Description** | Description is editable in the strategy detail view header area. Clicking the description text (or the "Add description" placeholder if empty) opens a textarea input. Maximum 2000 characters. Character count shown below the textarea. Save on blur or Ctrl+Enter. Cancel on Escape. |
| **FR-SM-022** | **Edit Tags Inline** | Tags can be edited inline in both the list view and detail view. In the list view, clicking the tags cell opens a tag popover with: (a) current tags displayed as removable chips (click X to remove), (b) an input field with autocomplete for adding new tags, (c) suggested tags section below the input (see FR-SM-041). In the detail view, tags are displayed as chips in the header with a "+" button to add new tags. Adding or removing a tag triggers an immediate `PUT /api/strategies/:id` with the updated `tags` array. |
| **FR-SM-023** | **Edit Folder Inline** | The folder assignment can be changed via a folder dropdown in the detail view settings or by dragging a strategy card/row to a different folder in the sidebar folder tree. The folder dropdown shows the full folder hierarchy as an indented tree. Selecting a folder triggers `PUT /api/strategies/:id` with `{ folder_id: newFolderId }`. |
| **FR-SM-024** | **Edit Strategy Code/Visual Config** | Clicking "Edit" on a strategy (from the list action menu or the detail view "Editor" tab) opens the appropriate editor based on `type`: Visual Builder for `type = 'visual'`, Code Editor for `type = 'code'` or `type = 'ai'`. The editor loads the current `code` or `visual_definition` from the strategy. Changes are auto-saved (FR-SM-006) and can be explicitly saved (which creates a new version per FR-SM-030). |
| **FR-SM-025** | **Change Status** | Strategy status can be changed through explicit user actions. Valid status transitions: |

**Status Transition Rules:**

| From | To | Trigger | Validation |
|------|-----|---------|-----------|
| `draft` | `ready` | User clicks "Mark Ready" or "Validate" and validation passes | Strategy must have code or visual_definition; must have instrument bound |
| `ready` | `running` | User deploys to paper or live trading | Instrument must be valid; capital must be allocated if required by risk settings |
| `running` | `stopped` | User clicks "Stop" on deployment | Graceful shutdown: close open positions if configured, cancel pending orders |
| `running` | `error` | Runtime error occurs during execution | Automatic transition; error details stored in audit_log |
| `stopped` | `ready` | User clicks "Re-enable" | Re-validates strategy configuration |
| `error` | `ready` | User acknowledges error and clicks "Reset" | Re-validates strategy configuration |
| Any except `running` | `archived` | User clicks "Archive" | Cannot archive while running |
| `archived` | `draft` | User clicks "Restore from Archive" | Moves back to previous folder or root |

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-026** | **Bulk Operations** | When one or more strategies are selected via checkboxes in the table view, a bulk action bar appears at the top of the table with the following actions: (a) **Bulk Tag** -- opens a tag popover to add tags to all selected strategies, (b) **Bulk Move** -- opens a folder picker to move all selected strategies to a folder, (c) **Bulk Archive** -- moves all selected strategies to archived status (skips any that are currently running, with a warning), (d) **Bulk Delete** -- soft-deletes all selected strategies (with confirmation dialog listing strategy names). The bulk action bar displays the count of selected items: "3 strategies selected". A "Deselect All" link clears the selection. Bulk operations are sent as a single `POST /api/strategies/bulk` request with the `BulkOperationRequest` payload. The response includes a summary: `{ success: number, failed: number, errors: { strategy_id: number, reason: string }[] }`. |
| **FR-SM-027** | **Concurrent Edit Detection** | When a user opens a strategy for editing, the frontend stores the strategy's `updated_at` timestamp. On every save attempt, the frontend sends the stored `updated_at` as an `If-Unmodified-Since` header (or `expected_updated_at` body field). The API compares this with the current `updated_at` in the database. If they differ (meaning another tab or auto-save modified the strategy), the API returns `409 Conflict` with the current version's data. The frontend displays a dialog: "This strategy has been modified since you loaded it. Would you like to: (1) Overwrite with your changes, (2) Reload the latest version (discard your changes), (3) Open a diff view to merge manually." Option 3 opens a side-by-side diff of the user's version and the server version. |

### 3.4 Delete Strategy

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-028** | **Soft Delete (Archive)** | Deleting a strategy first moves it to `status = 'archived'`. The archived strategy is hidden from the default list view but accessible via the "Archived" status filter or the "Archive" default folder. Archiving preserves all data (code, visual definition, versions, tags, folder assignment). An archived strategy can be restored via "Restore from Archive" which sets `status = 'draft'` and moves it back to its previous folder (or root if the folder no longer exists). Soft delete is the default behavior for the "Delete" action in the UI. |
| **FR-SM-029** | **Hard Delete** | Hard delete permanently removes a strategy and all associated data. It is only available for archived strategies. Triggered by clicking "Delete Permanently" in the Archive view. A confirmation dialog is shown: "Permanently delete '{strategy_name}'? This will also delete {N} versions, {M} backtest results, and cannot be undone." The dialog requires the user to type the strategy name to confirm (for strategies with associated backtests or deployments). Hard delete cascades: removes all `strategy_versions` rows, all `backtests` rows, and nullifies `strategy_id` on `trades` and `orders` rows (preserving trade history). `DELETE /api/strategies/:id/permanent` endpoint. |
| **FR-SM-029a** | **Delete Protection for Deployed Strategies** | A strategy with `status = 'running'` (actively deployed in paper or live trading) cannot be deleted or archived. The "Delete" and "Archive" actions are disabled (grayed out) with a tooltip: "Stop the strategy before deleting or archiving." If an API call attempts to delete a running strategy, return `400 Bad Request` with error: `"Cannot delete a strategy that is currently running. Stop the strategy first."`. |
| **FR-SM-029b** | **Cascade Behavior on Hard Delete** | When a strategy is permanently deleted: (1) All `strategy_versions` rows with matching `strategy_id` are deleted (ON DELETE CASCADE). (2) All `backtests` rows with matching `strategy_id` are deleted (ON DELETE CASCADE). (3) All `trades` rows with matching `strategy_id` have `strategy_id` set to NULL (ON DELETE SET NULL) -- preserving trade history for P&L reporting. (4) All `orders` rows with matching `strategy_id` have `strategy_id` set to NULL (ON DELETE SET NULL). (5) All `positions` rows with matching `strategy_id` have `strategy_id` set to NULL (ON DELETE SET NULL). (6) All `ai_conversations` with `context_type = 'strategy_review'` and `context_id` matching the strategy are deleted. (7) `portfolio_snapshots` with matching `strategy_id` are NOT deleted (they reflect historical portfolio state). |

---

## 4. Versioning System

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-030** | **Explicit Save Creates Version** | When a user clicks the "Save" button (Ctrl+S / Cmd+S) in the Visual Builder or Code Editor, the system: (1) Increments `strategies.version` by 1, (2) Creates a new `strategy_versions` row with the current `code` (or `visual_definition`), `parameters_schema`, `parameters_values`, and the new version number, (3) Updates `strategies.updated_at` to `NOW()`, (4) Optionally prompts for a changelog message (FR-SM-031). The save is atomic: if any step fails, the entire operation rolls back. A success toast notification is shown: "Strategy saved (v{N})". Auto-save drafts (FR-SM-006) do NOT trigger version creation -- only explicit saves do. |
| **FR-SM-031** | **Changelog Message** | When the user presses Save, a small inline input appears below the save button (or in a compact dialog) with placeholder text: "What changed? (optional)". The user can type a brief changelog message (max 500 characters) and press Enter to confirm, or press Escape / click away to save without a message. The changelog is stored in `strategy_versions.change_description`. If the user skips the message, `change_description` is set to NULL. Examples of auto-suggested messages (shown as placeholder hints): "Updated entry conditions", "Adjusted risk parameters", "Added time-based exit". |
| **FR-SM-032** | **Version Numbering** | Versions use sequential integers starting from 1. The version number is stored in both `strategies.version` (current) and `strategy_versions.version` (per-snapshot). Version numbers are never reused: if version 10 is the latest and the user restores version 5, a new version 11 is created (not overwriting version 10). The display format is "v1", "v2", etc. |
| **FR-SM-033** | **Version History Panel** | The "Versions" tab in the strategy detail view displays a chronological list of all versions (newest first). Each version entry shows: (a) version number badge ("v12"), (b) changelog message (or "No description" in muted text if NULL), (c) relative timestamp ("3 hours ago") with full datetime on hover, (d) action buttons: "View", "Diff", "Restore". The list is scrollable with a maximum height of 500px. If there are more than 20 versions, paginate with "Load More" at the bottom. |
| **FR-SM-034** | **Version Diff Viewer** | Clicking "Diff" on a version (or selecting two versions to compare) opens a side-by-side diff view. For code strategies: use a Monaco Diff Editor with green highlights for added lines, red for removed lines, and gray for unchanged context. For visual strategies: display two read-only ReactFlow canvases side by side, with added nodes highlighted in green, removed nodes in red, and moved/modified nodes in yellow. Added and removed edges are shown with dashed green and red lines respectively. The diff header shows "v{N} vs v{M}" with a swap button to reverse the comparison. By default, the diff compares the selected version against the immediately preceding version. |
| **FR-SM-035** | **Restore to Previous Version** | Clicking "Restore" on a version creates a new version (at the next sequential number) that copies the selected version's `code`, `visual_definition`, `parameters_schema`, and `parameters_values`. The `change_description` is auto-set to `"Restored from v{N}"`. The `strategies` table is updated with the restored content and the new version number. A confirmation dialog is shown: "Restore to v{N}? This will create a new version (v{current+1}) with the content from v{N}. Your current changes will be preserved as v{current}." The restore operation also triggers a save of the current state first (if unsaved changes exist) so that no work is lost. |
| **FR-SM-036** | **Version Limit and Pruning** | Each strategy can have a maximum of 50 versions. When a new version would exceed this limit, the oldest version is automatically deleted before inserting the new one. The pruning operates on a FIFO basis (version 1 is deleted when version 51 is created, then version 2 when version 52 is created, etc.). Pruned versions are permanently deleted from `strategy_versions`. A warning is shown when the version count reaches 45: "This strategy has {N}/50 versions. Oldest versions will be automatically removed when the limit is reached." Backtests that reference pruned versions retain the `strategy_version` integer (for historical reference) even though the version row no longer exists. |
| **FR-SM-037** | **Version Metadata Display** | Each version in the history panel shows additional metadata when expanded (click to expand): (a) `parameters_values` at that version (formatted as a key-value list), (b) size of the code/visual_definition (e.g., "142 lines" for code, "12 nodes, 15 edges" for visual), (c) whether any backtests were run against this specific version (linked backtest count). |

---

## 5. Tagging System

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-040** | **Free-Form Tags** | Users can create tags by typing any text into the tag input. Tag names are normalized: trimmed of whitespace, converted to lowercase, and limited to 50 characters. Allowed characters: alphanumeric, hyphens, and spaces. Invalid characters are silently stripped. A tag is created in the `strategy_tags` table the first time it is used. Duplicate tag names (case-insensitive) are prevented: typing "Momentum" reuses the existing "momentum" tag. |
| **FR-SM-041** | **Suggested Tags** | The tag input displays suggested tags when focused and empty. Built-in suggestions (always present): `momentum`, `mean-reversion`, `scalping`, `positional`, `options`, `equity`, `nifty`, `banknifty`, `intraday`, `swing`, `trend-following`, `breakout`, `hedging`, `iron-condor`, `straddle`, `strangle`. These are displayed as clickable chips in a "Suggested" section below the input. Suggestions that are already applied to the strategy are shown as disabled/checked. |
| **FR-SM-042** | **Tag Autocomplete** | As the user types in the tag input, display a dropdown of existing tags that match the typed prefix (case-insensitive). The dropdown shows: tag name, color swatch, and usage count (e.g., "momentum -- used in 5 strategies"). Results are sorted by usage count descending. Maximum 10 autocomplete suggestions shown. If the typed text matches no existing tags, show "Create new tag: '{text}'" as the last option. Pressing Enter on an autocomplete option applies it. Pressing Enter when no option is selected creates a new tag with the typed text. |
| **FR-SM-043** | **Tag Colors** | Each tag is assigned a color from a predefined palette of 12 colors. Colors are auto-assigned based on a hash of the tag name, ensuring the same tag always gets the same color across the application. The palette: |

**Tag Color Palette:**

| Index | Color | Hex Code | Tailwind Class |
|-------|-------|----------|---------------|
| 0 | Blue | `#3B82F6` | `bg-blue-500` |
| 1 | Green | `#22C55E` | `bg-green-500` |
| 2 | Purple | `#A855F7` | `bg-purple-500` |
| 3 | Orange | `#F97316` | `bg-orange-500` |
| 4 | Pink | `#EC4899` | `bg-pink-500` |
| 5 | Teal | `#14B8A6` | `bg-teal-500` |
| 6 | Yellow | `#EAB308` | `bg-yellow-500` |
| 7 | Red | `#EF4444` | `bg-red-500` |
| 8 | Indigo | `#6366F1` | `bg-indigo-500` |
| 9 | Cyan | `#06B6D4` | `bg-cyan-500` |
| 10 | Lime | `#84CC16` | `bg-lime-500` |
| 11 | Rose | `#F43F5E` | `bg-rose-500` |

Color assignment formula: `palette[hashCode(tagName) % 12]`.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-044** | **Tag Filtering** | The strategy list filter panel includes a tag filter with multi-select capability. Users can select one or more tags. An AND/OR toggle switch determines the filter logic: **OR mode** (default) -- show strategies that have ANY of the selected tags; **AND mode** -- show strategies that have ALL of the selected tags. The active tag mode is reflected in the URL query string: `?tags=momentum,intraday&tagMode=and`. The filter popover shows all tags sorted by usage count, with a search input to filter tags by name. |
| **FR-SM-045** | **Tag Management** | The `GET /api/strategies/tags` endpoint returns all tags with their usage counts. Tags with zero usage (no strategies reference them) are candidates for cleanup. A "Manage Tags" link in the filter popover (or in Settings) opens a dialog listing all tags with: name, color swatch, usage count, and a delete button. Deleting a tag removes it from all strategies that reference it (update `strategies.tags` array to remove the tag) and deletes the `strategy_tags` row. Confirmation dialog: "Delete tag '{name}'? It will be removed from {N} strategies." |
| **FR-SM-046** | **Maximum Tags Per Strategy** | A single strategy can have a maximum of 20 tags. When the limit is reached, the tag input is disabled with a tooltip: "Maximum of 20 tags reached. Remove a tag to add a new one." The API validates this limit and returns `400 Bad Request` if exceeded. |

---

## 6. Folder Organization

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-050** | **Folder Hierarchy** | Folders are organized in a tree structure with a maximum depth of 3 levels (root -> level 1 -> level 2 -> level 3). Level 0 is an implicit root that is not displayed. The folder tree is stored in the `strategy_folders` table using an adjacency list model (`parent_id` references `strategy_folders.id` or NULL for root-level folders). |
| **FR-SM-051** | **Default Folders** | The system initializes with three default folders that are created on first application startup: (1) **My Strategies** (`id = 1`, `parent_id = NULL`, `sort_order = 0`) -- the default folder for new strategies, (2) **Templates** (`id = 2`, `parent_id = NULL`, `sort_order = 1`) -- holds user-saved templates, (3) **Archive** (`id = 3`, `parent_id = NULL`, `sort_order = 2`) -- holds archived strategies. Default folders cannot be deleted or renamed (enforced by a `is_default` boolean column). Strategies without an explicit `folder_id` are displayed under "My Strategies". |
| **FR-SM-052** | **Folder Sidebar Tree** | The left sidebar of the strategy list page displays the folder tree. Each folder node shows: (a) folder icon (open/closed state), (b) folder name, (c) strategy count badge, (d) expand/collapse chevron for folders with children. The tree is collapsible at each level. Clicking a folder filters the strategy list to show only strategies in that folder (and optionally its subfolders, controlled by a "Include subfolders" toggle). The currently selected folder is highlighted with a primary color left border. A "All Strategies" option at the top of the tree shows all strategies regardless of folder. |
| **FR-SM-053** | **Create Folder** | A "New Folder" button (or right-click context menu) in the sidebar allows creating a new folder. A dialog opens with: (a) "Folder Name" input (required, max 100 characters, unique within the same parent), (b) "Description" textarea (optional, max 500 characters), (c) "Parent Folder" dropdown (defaults to the currently selected folder or root). Validation: name is required, no duplicate names at the same level, maximum depth of 3 levels. If the user tries to create a folder at level 4, show an error: "Maximum folder depth of 3 levels reached." |
| **FR-SM-054** | **Rename Folder** | Double-clicking a folder name in the sidebar (or selecting "Rename" from the context menu) makes the folder name inline-editable. Validation: same rules as create (non-empty, max 100 chars, unique within parent). Default folders cannot be renamed. |
| **FR-SM-055** | **Delete Folder** | Deleting a folder is available from the context menu or a delete button. Behavior depends on whether the folder contains strategies or subfolders: (a) **Empty folder** -- deleted immediately with confirmation dialog: "Delete folder '{name}'?". (b) **Folder with strategies** -- dialog: "Delete folder '{name}'? {N} strategies will be moved to '{parent folder name}'." Strategies are moved to the parent folder (or root if the deleted folder was at root level). (c) **Folder with subfolders** -- dialog: "Delete folder '{name}'? {N} subfolders and {M} strategies will be moved to '{parent folder name}'." All subfolders and their strategies are re-parented to the deleted folder's parent. Default folders cannot be deleted. |
| **FR-SM-056** | **Drag-Drop Strategies Between Folders** | Users can drag a strategy row (from the table view) or card (from the grid view) and drop it onto a folder in the sidebar tree. During the drag, the target folder highlights with a blue dashed border. Dropping triggers a `PUT /api/strategies/:id` with `{ folder_id: targetFolderId }`. Multiple selected strategies can be dragged together (bulk move). An animation shows the item(s) flying toward the target folder. The strategy list updates immediately (optimistic update with rollback on API failure). |
| **FR-SM-057** | **Drag-Drop Folder Reordering** | Folders can be reordered within the same parent by dragging and dropping. The `sort_order` column determines the display order. A drag handle icon appears on hover at the left of each folder name. Dropping a folder between two others updates the `sort_order` values. Folders can also be dragged into other folders to change their parent (respecting the 3-level depth limit). |
| **FR-SM-058** | **Folder Breadcrumb** | In the strategy detail view, a breadcrumb is displayed below the strategy name showing the folder path. Example: "My Strategies > Momentum > NIFTY Strategies". Each breadcrumb segment is clickable and navigates to that folder's filtered view in the strategy list. |

---

## 7. Import / Export

### 7.1 Export

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-060** | **Export Single Strategy** | The "Export" action (available in the strategy list action menu and the detail view) exports the strategy as a JSON file. The export payload follows the `StrategyExport` interface: includes `export_version`, `exported_at` timestamp, `platform` identifier, and the strategy's `name`, `description`, `type`, `code`, `visual_definition`, `parameters_schema`, `parameters_values`, `tags`, and `ai_prompt`. Version history is NOT included by default. The filename is `{strategy_name}_{timestamp}.json` (e.g., `nifty_mean_reversion_2026-02-14.json`). The file is downloaded via the browser's download API. File size is typically 5KB-50KB. |
| **FR-SM-061** | **Export with Versions** | An "Export with version history" checkbox in the export dialog includes all `strategy_versions` entries in the export payload under the `versions` array. Each version includes `version`, `code`, `visual_definition`, `parameters_schema`, `parameters_values`, `change_description`, and `created_at`. File size may be 50KB-500KB depending on version count. The checkbox is unchecked by default. |
| **FR-SM-062** | **Bulk Export** | When multiple strategies are selected in the list view, a "Export Selected" button appears in the bulk action bar. Bulk export packages all selected strategies into a ZIP file. Each strategy is a separate JSON file within the ZIP, following the same `StrategyExport` schema. The ZIP filename is `strategies_export_{timestamp}.zip`. A progress indicator shows the export progress for large selections. Maximum bulk export: 50 strategies at once. |
| **FR-SM-063** | **Export API Endpoint** | `GET /api/strategies/:id/export` returns the JSON payload with `Content-Type: application/json` and `Content-Disposition: attachment; filename="{name}_{date}.json"`. Query parameter `?includeVersions=true` includes version history. For bulk export, `POST /api/strategies/export/bulk` with `{ strategy_ids: number[], includeVersions: boolean }` returns a ZIP file with `Content-Type: application/zip`. |

### 7.2 Import

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-064** | **Import Single Strategy** | The "Import" button in the strategy list header opens a file picker dialog that accepts `.json` files. After file selection, the system: (1) Reads the file content, (2) Validates against the `StrategyExport` schema, (3) Displays an import preview dialog (FR-SM-065), (4) On user confirmation, creates the strategy. Maximum file size: 10MB. If the file is not valid JSON, show error: "Invalid file format. Expected a JSON file exported from Fortune Theorem." |
| **FR-SM-065** | **Import Preview Dialog** | After file validation, display a preview dialog showing: (a) Strategy name, (b) Strategy type (with icon), (c) Tags (as colored chips), (d) Number of versions included, (e) Validation warnings (yellow) -- e.g., "Strategy references indicator 'CustomMA' which is not available in this installation", (f) Validation errors (red) -- e.g., "Missing required field: type", (g) Conflict indicator -- if a strategy with the same name exists in the target folder, show: "A strategy named '{name}' already exists" with resolution options (FR-SM-066). Import is blocked if there are any validation errors. Warnings allow import to proceed with an acknowledgment checkbox: "I understand these warnings." |
| **FR-SM-066** | **Import Conflict Resolution** | If an imported strategy's name matches an existing strategy in the same folder, the preview dialog presents three resolution options as radio buttons: (a) **Skip** -- cancel the import of this strategy (default), (b) **Overwrite** -- replace the existing strategy's content with the imported data (preserves the existing `id`, resets version history), (c) **Create New** -- import as a new strategy with `" (Imported)"` appended to the name. The overwrite option shows a warning: "This will replace the existing strategy's code, parameters, and reset its version history." |
| **FR-SM-067** | **Import from ZIP** | The import file picker also accepts `.zip` files. When a ZIP is selected, the system extracts all `.json` files from the root level of the ZIP, validates each one, and displays a batch import preview: a list of all strategies found in the ZIP, each with its own validation status and conflict resolution options. The user can selectively enable/disable individual strategies for import via checkboxes. An "Import All" button imports all enabled strategies. A progress bar shows import progress for large batches. Maximum: 50 strategies per ZIP. |
| **FR-SM-068** | **Import Validation Rules** | The import validator checks the following: |

**Import Validation Rules:**

| Check | Severity | Message |
|-------|----------|---------|
| `export_version` is a supported version | Error | "Unsupported export version: {version}. Expected: 1.0" |
| `platform` is "fortune-theorem" | Warning | "This file was exported from '{platform}', not Fortune Theorem. Compatibility is not guaranteed." |
| `strategy.type` is valid enum value | Error | "Invalid strategy type: '{type}'. Expected: visual, code, or ai" |
| `strategy.name` is non-empty | Error | "Strategy name is required" |
| `strategy.name` does not exceed 200 characters | Error | "Strategy name exceeds 200 character limit" |
| `strategy.code` is present for code/ai types | Error | "Code strategy must include source code" |
| `strategy.visual_definition` is present for visual type | Error | "Visual strategy must include node/edge definition" |
| `strategy.visual_definition.nodes` is a valid array | Error | "Visual definition has invalid nodes structure" |
| `strategy.visual_definition` nodes reference valid types | Warning | "Unknown node type: '{type}'. It may not render correctly." |
| `strategy.parameters_schema` entries have valid types | Warning | "Parameter '{name}' has unsupported type: '{type}'" |
| `strategy.tags` contains valid strings | Warning | "Tag '{tag}' exceeds maximum length and will be truncated" |
| `strategy.tags` does not exceed 20 entries | Warning | "Strategy has more than 20 tags. Excess tags will be ignored." |
| JSON file size under 10MB | Error | "File exceeds maximum import size of 10MB" |
| ZIP file size under 100MB | Error | "ZIP file exceeds maximum import size of 100MB" |
| ZIP contains fewer than 50 JSON files | Error | "ZIP contains too many strategies. Maximum: 50" |

---

## 8. Templates

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-070** | **Built-In Templates** | The system ships with the following built-in strategy templates. These are read-only and cannot be modified or deleted. They are loaded from a static configuration file at application startup. |

**Built-In Strategy Templates:**

| Template Name | Type | Category | Description | Key Parameters |
|--------------|------|----------|-------------|----------------|
| SMA Crossover | `code` | momentum | Buys when fast SMA crosses above slow SMA, sells on reverse crossover. Includes time-based exit at 3:15 PM. | `fast_period` (default: 9), `slow_period` (default: 21), `quantity` (default: 1) |
| RSI Overbought/Oversold | `code` | mean-reversion | Buys when RSI drops below oversold level, sells when RSI rises above overbought level. ATR-based stop loss. | `rsi_period` (default: 14), `oversold` (default: 30), `overbought` (default: 70), `stop_loss_atr_mult` (default: 2) |
| MACD Signal | `code` | momentum | Enters long on MACD line crossing above signal line with histogram confirmation. Exits on reverse crossover. | `fast` (default: 12), `slow` (default: 26), `signal` (default: 9), `quantity` (default: 1) |
| Bollinger Band Breakout | `code` | breakout | Buys when price closes above upper Bollinger Band with volume confirmation. Mean-reversion exit at middle band. | `period` (default: 20), `stddev` (default: 2), `volume_mult` (default: 1.5) |
| VWAP Reversion | `code` | mean-reversion | Buys at VWAP support (price touches VWAP from above with RSI < 40). Target: previous high. Stop: ATR below VWAP. | `rsi_threshold` (default: 40), `atr_period` (default: 14), `atr_stop_mult` (default: 1.5) |
| Supertrend Following | `code` | trend-following | Follows Supertrend indicator: buys when Supertrend flips bullish, sells when bearish. Intraday only with 3:15 PM exit. | `st_period` (default: 10), `st_multiplier` (default: 3), `quantity` (default: 1) |
| Straddle Seller (F&O) | `code` | options | Sells ATM Straddle on NIFTY/BANKNIFTY at 9:20 AM. Adjusts on 30% premium increase. Exits at 3:15 PM or combined premium target. | `entry_time` (default: "09:20"), `adjustment_pct` (default: 30), `target_pct` (default: 50), `sl_pct` (default: 100) |
| Strangle Seller (F&O) | `code` | options | Sells OTM Strangle with strikes at specified delta distance. Time-based entry, adjustment on individual leg breach. | `otm_points` (default: 200), `entry_time` (default: "09:20"), `adjustment_pct` (default: 50), `quantity` (default: 1) |

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-071** | **Template Picker Dialog** | When the user selects "From Template" in the New Strategy dialog (FR-SM-007), a Template Picker sub-dialog opens. The dialog displays templates in a 2-column grid of cards. Each card shows: (a) template name (bold), (b) category badge, (c) 2-line description, (d) parameter count, (e) type icon (code/visual), (f) "Use Template" button. Templates are grouped by category with section headers: "Momentum", "Mean Reversion", "Breakout", "Options", "Trend Following". A search input at the top filters templates by name and description. User-saved templates (strategies in the "Templates" folder) appear in a separate "My Templates" section at the top. |
| **FR-SM-072** | **Use Template** | Clicking "Use Template" on a template card: (1) Creates a new strategy using FR-SM-004 logic, (2) Shows a brief "Strategy created from template" toast, (3) Redirects to the appropriate editor. The user can immediately start editing the template-derived strategy. All template parameters are pre-populated with default values in the parameter panel. |
| **FR-SM-073** | **Save as Template** | In the strategy detail view, a "Save as Template" action is available in the three-dot menu. Clicking it: (1) Shows a confirmation dialog: "Save '{strategy_name}' as a template? It will appear in your Templates folder and the Template Picker.", (2) On confirm, copies the strategy to the "Templates" folder with a new `id` and `name = "{strategy_name} (Template)"`, (3) The original strategy is unaffected. User-saved templates are regular strategies in the "Templates" folder and can be edited, deleted, and versioned like any other strategy. |
| **FR-SM-074** | **Template Parameters Preview** | In the Template Picker dialog, clicking on a template card (not the "Use Template" button) expands the card to show: (a) full description, (b) list of configurable parameters with names, types, default values, and ranges, (c) a read-only code preview (first 20 lines of the template code, with syntax highlighting). This allows users to evaluate a template before committing to use it. |

---

## 9. Strategy Detail View

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-080** | **Detail Page Route** | The strategy detail page is accessible at `/strategies/:id` where `:id` is the strategy's integer primary key. If the ID does not exist or refers to a permanently deleted strategy, display a 404 page: "Strategy not found" with a "Back to Strategies" link. |
| **FR-SM-081** | **Detail Page Header** | The header section spans the full width and contains: (a) strategy name (editable inline, FR-SM-020) in large font (text-2xl), (b) status badge (same colors as list view) to the right of the name, (c) type icon to the left of the name, (d) description below the name (editable, FR-SM-021) in muted text, (e) tags row below the description (editable chips, FR-SM-022), (f) folder breadcrumb below tags (FR-SM-058), (g) action buttons in the top-right: "Save" (primary), three-dot menu with: "Duplicate", "Export", "Save as Template", "Archive", "Delete". |
| **FR-SM-082** | **Detail Page Tabs** | Below the header, the detail page has a horizontal tab bar with five tabs: |

**Detail Page Tabs:**

| Tab | Label | Icon | Description |
|-----|-------|------|-------------|
| Editor | "Editor" | Code/nodes icon | Opens the Visual Builder or Code Editor based on strategy type |
| Versions | "Versions" | History/clock icon | Version history list with diff viewer |
| Backtests | "Backtests" | Chart/bar icon | List of all backtest runs for this strategy |
| Deployments | "Deployments" | Rocket/play icon | History of paper and live trading deployments |
| Settings | "Settings" | Gear icon | Strategy-specific parameters, risk configuration |

The active tab is indicated by an underline and bold text. Tab state is persisted in the URL hash (e.g., `/strategies/42#versions`). Default tab is "Editor" for draft strategies and "Settings" for running strategies.

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-083** | **Editor Tab** | The Editor tab renders the appropriate editor based on `strategy.type`: (a) `type = 'visual'` -- renders the Visual Builder canvas (02-STRATEGY-BUILDER/01) with the strategy's `visual_definition` loaded, (b) `type = 'code'` or `type = 'ai'` -- renders the Code Editor (02-STRATEGY-BUILDER/02) with the strategy's `code` loaded. The editor fills the available viewport below the tabs (minimum height 500px). The editor has its own toolbar (Save, Undo/Redo, etc.) as defined in the respective editor specifications. For AI-type strategies, the AI tab is also available within the editor for continued AI iteration. |
| **FR-SM-084** | **Versions Tab** | The Versions tab displays the version history panel (FR-SM-033) occupying the full width. The panel includes: (a) version list on the left (40% width), (b) diff/preview area on the right (60% width). Selecting a version in the list shows its content in the preview area. Selecting two versions (Ctrl+click) shows the diff between them in the preview area. The "Restore" button is in the version list for each entry. |
| **FR-SM-085** | **Backtests Tab** | The Backtests tab displays a table of all backtests run for this strategy, sourced from `GET /api/backtests?strategy_id=:id`. Columns: (a) Backtest ID, (b) Strategy Version ("v{N}"), (c) Date Range (start - end), (d) Status (completed/running/failed), (e) Net P&L (colored green/red), (f) Total Trades, (g) Win Rate (%), (h) Max Drawdown (%), (i) Sharpe Ratio, (j) Run Date. Clicking a row navigates to the backtest detail page at `/backtests/:id`. A "Run Backtest" button in the tab header opens the backtest configuration dialog (as defined in 03-BACKTESTING/01). |
| **FR-SM-086** | **Deployments Tab** | The Deployments tab displays a history of all paper and live trading sessions for this strategy. Each entry shows: (a) mode badge ("Paper" in blue, "Live" in green), (b) start time, (c) end time (or "Running" if active), (d) duration, (e) realized P&L, (f) total trades, (g) status (completed/stopped/error). If the strategy is currently deployed, the active deployment is shown at the top with a green "Running" badge and live P&L updating via WebSocket. A "Deploy" button in the tab header opens the deployment configuration dialog with paper/live mode selection. |
| **FR-SM-087** | **Settings Tab** | The Settings tab provides strategy-specific configuration organized in sections: |

**Settings Tab Sections:**

| Section | Fields | Details |
|---------|--------|---------|
| Instrument | `instrument_token`, `exchange`, `tradingsymbol` | Instrument picker with search/autocomplete. Displays currently bound instrument with exchange badge. |
| Parameters | Dynamic from `parameters_schema` | Renders each parameter as its appropriate input control (number input with min/max/step for numbers, dropdown for select, checkbox for boolean). Values are stored in `parameters_values`. "Reset to Defaults" button restores `parameters_schema[].default` values. |
| Risk Management | `capital_allocated`, `max_positions`, `product_type` | Capital input (INR, numeric with thousand separators), max positions spinner (min 1, max 100), product type dropdown (CNC/MIS/NRML). |
| Auto-Start | `is_enabled` | Toggle switch: "Automatically start this strategy when the application launches." Only applicable if the strategy was previously in `running` state. |
| Danger Zone | Delete, Archive | Red-bordered section with "Archive Strategy" and "Delete Strategy" buttons. Disabled if running. |

---

## 10. UI Requirements

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-090** | **Routing** | Strategy list page: `/strategies`. Strategy detail page: `/strategies/:id`. Strategy editor: `/strategies/:id` (Editor tab is the default view). All routes are protected (require application to be initialized). Routes support deep-linking with query parameters for filters, sort, and pagination. |
| **FR-SM-091** | **Dark Theme Consistency** | All strategy management UI follows the design system defined in `00-OVERVIEW/04-design-system.md`. Primary backgrounds: `zinc-900` for page background, `zinc-800` for card/panel backgrounds, `zinc-700` for input backgrounds. Text: `zinc-100` for primary text, `zinc-400` for secondary/muted text. Borders: `zinc-700`. Hover states: `zinc-700` on cards, `zinc-600` on buttons. All colors reference CSS custom properties for theme switching support. |
| **FR-SM-092** | **shadcn/ui Components** | Use the following shadcn/ui components for consistency: `DataTable` for strategy list, `Card` for grid view, `Dialog` for modals, `Popover` for filter/tag dropdowns, `Badge` for status and tags, `Button` for actions, `Input` for text fields, `Textarea` for description, `Select` for dropdowns, `Tabs` for detail view navigation, `Toast` for notifications, `Skeleton` for loading states, `DropdownMenu` for action menus, `Command` for search/autocomplete, `Breadcrumb` for folder paths. |
| **FR-SM-093** | **Toast Notifications** | Display toast notifications (bottom-right corner, auto-dismiss after 4 seconds) for the following operations: |

**Toast Notifications:**

| Operation | Toast Type | Message |
|-----------|-----------|---------|
| Strategy created | Success | "Strategy '{name}' created" |
| Strategy saved | Success | "Strategy saved (v{version})" |
| Strategy deleted (soft) | Info | "Strategy archived" with "Undo" action link |
| Strategy deleted (hard) | Success | "Strategy permanently deleted" |
| Strategy imported | Success | "Strategy '{name}' imported successfully" |
| Strategy exported | Success | "Strategy exported" |
| Bulk operation | Success | "{N} strategies {operation}" (e.g., "3 strategies archived") |
| Tag added | Info | "Tag '{name}' added" |
| Folder created | Success | "Folder '{name}' created" |
| Version restored | Success | "Restored to v{N}" |
| Auto-save failed | Warning | "Auto-save failed. Changes preserved locally." |
| Import validation failed | Error | "Import failed: {error_message}" |
| Delete blocked (running) | Error | "Cannot delete a running strategy. Stop it first." |
| Concurrent edit conflict | Warning | "Strategy modified by another session." |

| Req ID | Requirement | Details |
|--------|-------------|---------|
| **FR-SM-094** | **Loading Skeletons** | Display loading skeletons during data fetch for all views: (a) **Strategy list (table)**: 5 rows of skeleton pulses matching the table column widths, (b) **Strategy list (grid)**: 6 skeleton cards (280px x 180px) with pulsing gray rectangles, (c) **Strategy detail header**: skeleton rectangles for name, description, tags, and breadcrumb, (d) **Version history**: 5 skeleton list items, (e) **Backtest list**: 5 skeleton table rows. Skeletons use the `Skeleton` component from shadcn/ui with `bg-zinc-800` base and `bg-zinc-700` pulse animation. Loading states resolve within 2 seconds under normal conditions. If loading takes longer than 5 seconds, display an additional "Taking longer than expected..." text below the skeleton. |
| **FR-SM-095** | **Responsive Layout** | The strategy list page is responsive. At viewports below 1024px: (a) the folder sidebar collapses to a dropdown, (b) the grid view defaults to 2 columns, (c) the table view hides lower-priority columns (folder, last backtest P&L) behind a horizontal scroll. At viewports below 768px: (a) only table view is available (grid disabled), (b) columns reduced to: name, status, last modified, actions. The strategy detail page at viewports below 1024px stacks the version list and diff viewer vertically instead of side-by-side. |
| **FR-SM-096** | **Keyboard Shortcuts** | The strategy list page supports the following keyboard shortcuts: |

**Keyboard Shortcuts:**

| Shortcut | Action | Context |
|----------|--------|---------|
| `/` | Focus search input | Strategy list page |
| `n` | Open new strategy dialog | Strategy list page (when no input focused) |
| `Ctrl+S` / `Cmd+S` | Save strategy | Strategy editor |
| `Ctrl+Z` / `Cmd+Z` | Undo | Strategy editor |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo | Strategy editor |
| `Escape` | Close dialog/popover | Any dialog or popover open |
| `Delete` / `Backspace` | Delete selected strategies | Strategy list (with selection) |
| `Ctrl+A` / `Cmd+A` | Select all strategies | Strategy list |
| `Ctrl+E` / `Cmd+E` | Export selected | Strategy list (with selection) |

---

## 11. API Endpoints

### 11.1 Strategy CRUD

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/strategies` | List strategies with filters and pagination | -- | `{ data: StrategyListItem[], total: number, page: number, limit: number }` |
| `POST` | `/api/strategies` | Create a new strategy | `{ name, type, code?, visual_definition?, folder_id?, tags?, template_id? }` | `Strategy` |
| `GET` | `/api/strategies/:id` | Get full strategy detail | -- | `Strategy` |
| `PUT` | `/api/strategies/:id` | Update strategy fields | `Partial<Strategy>` | `Strategy` |
| `DELETE` | `/api/strategies/:id` | Soft delete (archive) | -- | `{ success: true }` |
| `DELETE` | `/api/strategies/:id/permanent` | Hard delete | -- | `{ success: true }` |

**Query Parameters for `GET /api/strategies`:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `page` | `number` | `1` | Page number (1-indexed) |
| `limit` | `number` | `20` | Items per page (max 100) |
| `search` | `string` | -- | Search term for name/description |
| `type` | `string` | -- | Comma-separated types: `visual,code,ai` |
| `status` | `string` | -- | Comma-separated statuses: `draft,ready,running,stopped,error,archived` |
| `tags` | `string` | -- | Comma-separated tag names |
| `tagMode` | `string` | `or` | Tag filter mode: `and` or `or` |
| `folder_id` | `number` | -- | Filter by folder ID |
| `includeSubfolders` | `boolean` | `false` | Include strategies in subfolders |
| `sort` | `string` | `updated_at` | Sort field: `name`, `created_at`, `updated_at`, `last_backtest_pnl` |
| `dir` | `string` | `desc` | Sort direction: `asc` or `desc` |

### 11.2 Versioning

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/strategies/:id/versions` | List all versions for a strategy | -- | `StrategyVersion[]` |
| `POST` | `/api/strategies/:id/versions` | Create a new version (explicit save) | `{ code?, visual_definition?, parameters_schema?, parameters_values?, change_description? }` | `StrategyVersion` |
| `GET` | `/api/strategies/:id/versions/:vid` | Get a specific version | -- | `StrategyVersion` |
| `POST` | `/api/strategies/:id/restore/:vid` | Restore strategy to a version | -- | `{ strategy: Strategy, version: StrategyVersion }` |

### 11.3 Import / Export

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/strategies/:id/export` | Export strategy as JSON | Query: `?includeVersions=true` | `StrategyExport` (JSON download) |
| `POST` | `/api/strategies/import` | Import strategy from JSON | `multipart/form-data` with `file` field | `{ strategy: Strategy, warnings: string[] }` |
| `POST` | `/api/strategies/import/preview` | Preview import without creating | `multipart/form-data` with `file` field | `ImportPreview` |
| `POST` | `/api/strategies/export/bulk` | Export multiple strategies as ZIP | `{ strategy_ids: number[], includeVersions: boolean }` | ZIP file download |

### 11.4 Bulk Operations

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `POST` | `/api/strategies/bulk` | Perform bulk operation | `BulkOperationRequest` | `{ success: number, failed: number, errors: { strategy_id: number, reason: string }[] }` |

### 11.5 Tags

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/strategies/tags` | List all tags with usage counts | -- | `StrategyTag[]` |
| `DELETE` | `/api/strategies/tags/:id` | Delete a tag (removes from all strategies) | -- | `{ success: true, affected_strategies: number }` |

### 11.6 Folders

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|-------------|----------|
| `GET` | `/api/strategies/folders` | List folder tree | -- | `StrategyFolder[]` (nested tree) |
| `POST` | `/api/strategies/folders` | Create a folder | `{ name, description?, parent_id? }` | `StrategyFolder` |
| `PUT` | `/api/strategies/folders/:fid` | Update folder name/description/sort_order | `Partial<StrategyFolder>` | `StrategyFolder` |
| `DELETE` | `/api/strategies/folders/:fid` | Delete a folder | -- | `{ success: true, moved_strategies: number }` |

### 11.7 Error Response Format

All error responses follow a consistent format:

```json
{
  "error": {
    "code": "STRATEGY_NOT_FOUND",
    "message": "Strategy with ID 42 not found",
    "details": {}
  }
}
```

**Standard Error Codes:**

| HTTP Status | Error Code | Description |
|-------------|-----------|-------------|
| 400 | `VALIDATION_ERROR` | Request body validation failed |
| 400 | `CANNOT_DELETE_RUNNING` | Cannot delete/archive a running strategy |
| 400 | `MAX_TAGS_EXCEEDED` | Strategy already has 20 tags |
| 400 | `MAX_FOLDER_DEPTH` | Cannot create folder beyond 3 levels |
| 400 | `CANNOT_DELETE_DEFAULT_FOLDER` | Cannot delete or rename default folders |
| 404 | `STRATEGY_NOT_FOUND` | Strategy with given ID not found |
| 404 | `VERSION_NOT_FOUND` | Strategy version not found |
| 404 | `FOLDER_NOT_FOUND` | Folder with given ID not found |
| 409 | `CONCURRENT_EDIT_CONFLICT` | Strategy modified since last load |
| 409 | `DUPLICATE_NAME_IN_FOLDER` | Strategy name already exists in folder |
| 422 | `IMPORT_VALIDATION_FAILED` | Import file failed schema validation |

---

## 12. Database Tables

### 12.1 strategies Table

Refer to the full definition in `16-DATABASE/01-database-schema.md`, Section 3.3. The Strategy Management module adds the following columns to the existing schema:

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `folder_id` | `INTEGER` | YES | `NULL` | Foreign key to `strategy_folders.id`. Replaces the flat `folder VARCHAR(200)` column with a proper FK reference to the hierarchical folder system. `NULL` means the strategy is in the root "My Strategies" folder. |
| `ai_prompt` | `TEXT` | YES | `NULL` | The original natural language prompt used to generate the strategy via AI. Only populated for `type = 'ai'`. Used for reference and potential regeneration. |
| `last_backtest_pnl` | `DECIMAL(14,2)` | YES | `NULL` | Denormalized: Net P&L of the most recent completed backtest for this strategy. Updated by a trigger or application code after backtest completion. |
| `last_backtest_at` | `TIMESTAMPTZ` | YES | `NULL` | Denormalized: Timestamp of the most recent completed backtest. |
| `last_deployed_at` | `TIMESTAMPTZ` | YES | `NULL` | Denormalized: Timestamp of the most recent paper or live deployment. |

**Additional Indexes:**

```sql
-- Full-text search on name and description
CREATE INDEX idx_strategies_name_search ON strategies USING gin(to_tsvector('english', name || ' ' || COALESCE(description, '')));

-- Filter by tags (GIN index on text array)
CREATE INDEX idx_strategies_tags ON strategies USING gin(tags);

-- Filter by folder_id
CREATE INDEX idx_strategies_folder_id ON strategies(folder_id);

-- Sort by last backtest P&L (for performance ranking)
CREATE INDEX idx_strategies_backtest_pnl ON strategies(last_backtest_pnl DESC NULLS LAST);
```

### 12.2 strategy_versions Table

Refer to the full definition in `16-DATABASE/01-database-schema.md`, Section 3.4. No schema changes required. The Strategy Management module uses this table as-is for versioning operations (FR-SM-030 through FR-SM-037).

### 12.3 strategy_tags Table (New)

```sql
CREATE TABLE strategy_tags (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  color VARCHAR(7) NOT NULL,          -- Hex color code (e.g., '#3B82F6')
  usage_count INTEGER DEFAULT 0,       -- Denormalized count of strategies using this tag
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure unique tag names (case-insensitive)
CREATE UNIQUE INDEX idx_strategy_tags_name_lower ON strategy_tags(LOWER(name));
```

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `id` | `SERIAL` | NO | auto-increment | Primary key. |
| `name` | `VARCHAR(50)` | NO | -- | Tag name, normalized to lowercase. Must be unique (case-insensitive). |
| `color` | `VARCHAR(7)` | NO | -- | Hex color code auto-assigned from the tag color palette (FR-SM-043). |
| `usage_count` | `INTEGER` | YES | `0` | Denormalized count of strategies referencing this tag. Updated by application code when tags are added/removed from strategies. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | When the tag was first created. |

**Note:** Tags are stored both in the `strategy_tags` registry (for metadata and autocomplete) and in the `strategies.tags` text array column (for efficient filtering). The application layer keeps these in sync: when a tag is added to a strategy, it is added to the `strategies.tags` array AND the `strategy_tags.usage_count` is incremented; when removed, the reverse.

### 12.4 strategy_folders Table (New)

```sql
CREATE TABLE strategy_folders (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  parent_id INTEGER REFERENCES strategy_folders(id) ON DELETE SET NULL,
  sort_order INTEGER DEFAULT 0,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  -- Unique folder name within same parent
  UNIQUE(parent_id, name)
);

-- Seed default folders
INSERT INTO strategy_folders (name, sort_order, is_default) VALUES
  ('My Strategies', 0, true),
  ('Templates', 1, true),
  ('Archive', 2, true);
```

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `id` | `SERIAL` | NO | auto-increment | Primary key. Referenced by `strategies.folder_id` and self-referencing `parent_id`. |
| `name` | `VARCHAR(100)` | NO | -- | Folder name. Must be unique within the same parent (enforced by UNIQUE constraint). |
| `description` | `TEXT` | YES | `NULL` | Optional description of the folder's purpose. |
| `parent_id` | `INTEGER` | YES | `NULL` | Self-referencing FK. `NULL` = root-level folder. Points to the parent folder's `id`. ON DELETE SET NULL (if parent is deleted, folder becomes root-level). |
| `sort_order` | `INTEGER` | YES | `0` | Display order within the parent. Lower values appear first. |
| `is_default` | `BOOLEAN` | YES | `false` | If `true`, this is a system-created folder that cannot be renamed or deleted. |
| `created_at` | `TIMESTAMPTZ` | YES | `NOW()` | Row creation timestamp. |
| `updated_at` | `TIMESTAMPTZ` | YES | `NOW()` | Last modification timestamp. |

**Drizzle ORM Schema File:** `src/db/schema/strategy-folders.ts`

```typescript
import { pgTable, serial, varchar, text, integer, boolean, timestamp, unique } from 'drizzle-orm/pg-core';

export const strategyFolders = pgTable('strategy_folders', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  description: text('description'),
  parentId: integer('parent_id').references(() => strategyFolders.id, { onDelete: 'set null' }),
  sortOrder: integer('sort_order').default(0),
  isDefault: boolean('is_default').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  uniqueNamePerParent: unique().on(table.parentId, table.name),
}));
```

**Drizzle ORM Schema File:** `src/db/schema/strategy-tags.ts`

```typescript
import { pgTable, serial, varchar, integer, timestamp } from 'drizzle-orm/pg-core';

export const strategyTags = pgTable('strategy_tags', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  color: varchar('color', { length: 7 }).notNull(),
  usageCount: integer('usage_count').default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});
```

---

## 13. Integration Points

| Integration | Module Reference | Direction | Description |
|-------------|-----------------|-----------|-------------|
| Visual Strategy Builder | `02-STRATEGY-BUILDER/01-visual-strategy-builder.md` | Bidirectional | Strategy Management saves/loads `visual_definition` JSON to/from the Visual Builder canvas. Creating a visual strategy navigates to the builder; saving in the builder calls the strategy versioning API. |
| Code Strategy Editor | `02-STRATEGY-BUILDER/02-code-strategy-editor.md` | Bidirectional | Strategy Management saves/loads `code` TypeScript source to/from the Code Editor. Creating a code strategy navigates to the editor; saving in the editor calls the strategy versioning API. |
| AI Strategy Generation | `02-STRATEGY-BUILDER/03-ai-strategy-generation.md` | Inbound | When AI generates and the user accepts code, a new strategy is created (or existing strategy updated) via the Strategy Management create/update APIs. The AI conversation is linked via `ai_conversations.context_id`. |
| Backtesting Engine | `03-BACKTESTING/01-backtesting-engine.md` | Outbound | The Backtests tab fetches backtest results by `strategy_id`. Running a backtest passes the current `code`/`visual_definition` and `version` to the engine. Backtest completion updates `strategies.last_backtest_pnl` and `last_backtest_at`. |
| Backtest Results | `03-BACKTESTING/02-backtest-results-visualization.md` | Outbound | Backtest results reference `strategy_id` and `strategy_version` for traceability. |
| Paper Trading | `04-PAPER-TRADING/01-paper-trading-engine.md` | Outbound | Deploying a strategy to paper trading sets `strategies.status = 'running'` and `current_mode = 'paper'`. Strategy Management checks deployment status before allowing delete/archive. |
| Live Trading | `05-LIVE-TRADING/01-live-trading-engine.md` | Outbound | Deploying a strategy to live trading sets `strategies.status = 'running'` and `current_mode = 'live'`. Delete protection: a live-deployed strategy cannot be deleted or archived until stopped. Updates `last_deployed_at`. |
| Trade Monitor | `06-TRADE-MONITOR/01-trade-monitor-realtime.md` | Outbound | Trade monitor displays the active strategy name and links back to the strategy detail view. |
| P&L Analytics | `07-PNL-ANALYTICS/01-pnl-analytics.md` | Outbound | P&L analytics can filter by `strategy_id` to show per-strategy performance. |
| Dashboard | `01-DASHBOARD/01-dashboard-home.md` | Outbound | Dashboard may display recent strategies, active deployments, and quick-access links to the strategy list. |
| Database Schema | `16-DATABASE/01-database-schema.md` | Foundation | Strategy Management uses the `strategies`, `strategy_versions` tables defined in the database schema, plus the new `strategy_tags` and `strategy_folders` tables. |
| WebSocket Infrastructure | `17-WEBSOCKET-REALTIME/01-websocket-infrastructure.md` | Inbound | WebSocket events for auto-save status, concurrent edit notifications, and live deployment P&L updates in the detail view. |

---

## 14. Edge Cases & Error Handling

| Req ID | Scenario | Expected Behavior |
|--------|----------|-------------------|
| **FR-SM-100** | **Concurrent edit from multiple tabs** | If a user opens the same strategy in two browser tabs and saves in both, the second save receives a `409 Conflict` response. The conflict resolution dialog (FR-SM-027) is shown, allowing overwrite, reload, or merge. |
| **FR-SM-101** | **Import file with invalid JSON** | The import parser catches `JSON.parse` errors and displays: "The selected file is not valid JSON. Please check the file and try again." with the specific parse error line number if available. |
| **FR-SM-102** | **Import file from different platform** | If the `platform` field is not `"fortune-theorem"`, a warning is shown: "This file was exported from '{platform}'. Some features may not be compatible." Import is still allowed if no errors exist. |
| **FR-SM-103** | **Import file with missing required fields** | Each missing required field generates an error entry in the validation result. All errors are shown in the preview dialog. Import is blocked until errors are resolved (which requires re-exporting from the source). |
| **FR-SM-104** | **Strategy name uniqueness within folder** | When creating or renaming a strategy, the API checks for name uniqueness (case-insensitive) within the same `folder_id`. If a conflict is found, return `409 Conflict` with `DUPLICATE_NAME_IN_FOLDER` error code. The UI shows: "A strategy with this name already exists in this folder. Please choose a different name." |
| **FR-SM-105** | **Folder deletion with nested content** | When deleting a folder that contains subfolders and/or strategies, all contents are moved to the deleted folder's parent (FR-SM-055). If the deleted folder is at root level, contents move to the "My Strategies" default folder. The operation is atomic: if re-parenting fails, the folder delete is rolled back. |
| **FR-SM-106** | **Folder depth limit exceeded** | When dragging a folder into another folder that would result in a depth > 3, the drop is rejected with a visual indicator (red border on target) and a tooltip: "Cannot nest folders deeper than 3 levels." The API enforces this server-side by walking the parent chain before accepting the update. |
| **FR-SM-107** | **Bulk delete includes running strategies** | If a bulk delete selection includes running strategies, those strategies are skipped. The response includes a summary: "3 of 5 strategies archived. 2 strategies were skipped because they are currently running." The skipped strategies are listed with their names and status. |
| **FR-SM-108** | **Version limit reached during save** | When saving creates the 51st version, the oldest version is automatically pruned. If the pruned version has backtests referencing it, the `backtests.strategy_version` integer is preserved (as a historical marker) even though the `strategy_versions` row is deleted. A subtle info notification: "Oldest version (v{N}) was removed to stay within the 50-version limit." |
| **FR-SM-109** | **Auto-save failure** | If the auto-save AJAX request fails (network error, server error), the system: (1) retains the unsaved changes in the Zustand store, (2) displays a persistent yellow warning bar above the editor: "Auto-save failed. Your changes are preserved locally. Click Save to save manually.", (3) retries auto-save on the next 30-second cycle, (4) if 3 consecutive auto-saves fail, the warning escalates: "Unable to reach the server. Please check your connection and save manually." |
| **FR-SM-110** | **Export of strategy with no code/visual** | If a strategy has `status = 'draft'` and neither `code` nor `visual_definition` is populated (e.g., just created but never edited), the export contains empty `code: null` and `visual_definition: null`. A warning is included in the export: "This strategy has no content." Importing such a file creates a blank draft strategy. |
| **FR-SM-111** | **Browser refresh during editing** | The editor registers a `beforeunload` event listener when unsaved changes exist (changes since last auto-save or explicit save). The browser shows its native confirmation dialog: "You have unsaved changes. Are you sure you want to leave?" This does not apply if the last auto-save was successful within the last 5 seconds. |
| **FR-SM-112** | **Tag deletion propagation** | When a tag is deleted via "Manage Tags", the system removes the tag from the `strategies.tags` array of every strategy that references it, using a single `UPDATE strategies SET tags = array_remove(tags, 'tagname') WHERE 'tagname' = ANY(tags)` query. The operation is atomic and the response includes the count of affected strategies. |
| **FR-SM-113** | **Restoring a version while strategy is running** | If a strategy is currently deployed (`status = 'running'`) and the user attempts to restore a previous version, show a confirmation dialog: "This strategy is currently running. Restoring to v{N} will stop the strategy, apply the changes, and set it to 'stopped' status. You will need to re-deploy manually." On confirm: stop strategy, create new version from restored content, set `status = 'stopped'`. |

---

## 15. Acceptance Criteria

| AC ID | Acceptance Criterion | Linked FR |
|-------|---------------------|-----------|
| **AC-SM-001** | A user can create a new strategy from the Visual Builder, Code Editor, AI Generation, or Template options, and the strategy appears in the strategy list with `status = 'draft'`. | FR-SM-001 through FR-SM-004, FR-SM-007 |
| **AC-SM-002** | A user can create a strategy from an imported JSON file, with the import preview showing name, type, tags, validation warnings/errors, and conflict resolution options. | FR-SM-005, FR-SM-064 through FR-SM-066 |
| **AC-SM-003** | The strategy list page displays strategies in both table and grid views with all specified columns/fields, and the view toggle switches between them. | FR-SM-010 through FR-SM-012 |
| **AC-SM-004** | A user can search strategies by name and description, with results updating within 500ms of typing (300ms debounce + query time). | FR-SM-013 |
| **AC-SM-005** | A user can filter strategies by type, status, tags (with AND/OR toggle), folder, and instrument, with filters persisted in the URL query string. | FR-SM-014, FR-SM-015 |
| **AC-SM-006** | A user can sort the strategy list by name, created date, modified date, and performance, with the sort state persisted in the URL. | FR-SM-016 |
| **AC-SM-007** | The strategy list paginates at 20 items per page with Previous/Next controls and total count display. | FR-SM-017 |
| **AC-SM-008** | A user can edit a strategy's name, description, tags, and folder inline (in both list and detail views) with immediate persistence via API. | FR-SM-020 through FR-SM-023 |
| **AC-SM-009** | Editing a strategy opens the correct editor (Visual Builder for visual type, Code Editor for code/ai type) with the strategy's content loaded. | FR-SM-024, FR-SM-083 |
| **AC-SM-010** | A user can change a strategy's status through valid transitions only; invalid transitions are blocked with appropriate error messages. | FR-SM-025 |
| **AC-SM-011** | A user can select multiple strategies and perform bulk tag, bulk move, bulk archive, and bulk delete operations, with a summary of successes and failures. | FR-SM-026 |
| **AC-SM-012** | Deleting a strategy first archives it (soft delete); permanent delete is only available from the archive and requires name-typing confirmation for strategies with associated data. | FR-SM-028, FR-SM-029 |
| **AC-SM-013** | A running strategy cannot be deleted or archived; the delete/archive actions are visually disabled with an explanatory tooltip. | FR-SM-029a |
| **AC-SM-014** | Every explicit save (Ctrl+S) creates a new version with an incremented version number and optional changelog message, and displays a success toast. | FR-SM-030, FR-SM-031, FR-SM-032 |
| **AC-SM-015** | Auto-save runs every 30 seconds without creating versions, and shows a subtle "Auto-saved at HH:MM:SS" indicator. | FR-SM-006 |
| **AC-SM-016** | The version history panel displays all versions (newest first) with version number, changelog, timestamp, and action buttons (View, Diff, Restore). | FR-SM-033 |
| **AC-SM-017** | The diff viewer shows a side-by-side comparison of two versions: green for added lines/nodes, red for removed, gray for unchanged context. | FR-SM-034 |
| **AC-SM-018** | Restoring a previous version creates a new version (does not overwrite) with `change_description = "Restored from v{N}"` and saves the current state first if unsaved changes exist. | FR-SM-035 |
| **AC-SM-019** | When version count exceeds 50, the oldest version is automatically pruned, with a warning displayed at 45 versions. | FR-SM-036 |
| **AC-SM-020** | A user can create, autocomplete, and apply free-form tags, with tag colors auto-assigned from the defined palette and consistent across the application. | FR-SM-040 through FR-SM-043 |
| **AC-SM-021** | Tag filters support multi-select with AND/OR toggle, and the active filter state is reflected in the URL. | FR-SM-044 |
| **AC-SM-022** | A user can create, rename, reorder, and delete folders up to 3 levels deep, with default folders (My Strategies, Templates, Archive) protected from deletion/rename. | FR-SM-050 through FR-SM-055 |
| **AC-SM-023** | A user can drag-and-drop strategies between folders in the sidebar, with immediate visual feedback and optimistic UI updates. | FR-SM-056 |
| **AC-SM-024** | A user can export a single strategy as JSON (with or without version history) and the downloaded file conforms to the `StrategyExport` schema. | FR-SM-060, FR-SM-061 |
| **AC-SM-025** | A user can export multiple selected strategies as a ZIP file containing individual JSON files. | FR-SM-062 |
| **AC-SM-026** | A user can import a strategy from a JSON file with preview, validation, and conflict resolution (skip/overwrite/create new). | FR-SM-064 through FR-SM-066 |
| **AC-SM-027** | A user can import multiple strategies from a ZIP file with batch preview and selective import. | FR-SM-067 |
| **AC-SM-028** | All 8 built-in templates are available in the Template Picker, and using a template creates a new strategy pre-populated with the template's code and parameters. | FR-SM-070 through FR-SM-072 |
| **AC-SM-029** | A user can save any strategy as a user template, and the template appears in the "My Templates" section of the Template Picker. | FR-SM-073 |
| **AC-SM-030** | The strategy detail page displays the header (name, status, type, tags, breadcrumb) and five tabs (Editor, Versions, Backtests, Deployments, Settings) with correct content in each. | FR-SM-080 through FR-SM-087 |
| **AC-SM-031** | Concurrent edit detection works: if two sessions modify the same strategy, the second save receives a conflict warning with overwrite/reload/merge options. | FR-SM-027, FR-SM-100 |
| **AC-SM-032** | All toast notifications display correctly for create, save, delete, import, export, and error scenarios, with auto-dismiss after 4 seconds. | FR-SM-093 |
| **AC-SM-033** | Loading skeletons display during data fetch for all views (list table, list grid, detail header, version history, backtest list) and resolve within 2 seconds under normal conditions. | FR-SM-094 |
| **AC-SM-034** | All keyboard shortcuts (`/` for search, `n` for new, `Ctrl+S` for save, `Escape` for close, `Delete` for delete) function correctly in their respective contexts. | FR-SM-096 |
| **AC-SM-035** | All API endpoints return correctly formatted responses with proper HTTP status codes, and error responses follow the standard error format with documented error codes. | Section 11 |
| **AC-SM-036** | Strategy name uniqueness is enforced within the same folder, with appropriate error messages for duplicates. | FR-SM-008, FR-SM-104 |
| **AC-SM-037** | Browser refresh during editing triggers an unsaved-changes warning dialog when there are changes since the last successful save. | FR-SM-111 |
| **AC-SM-038** | The dark theme is consistent across all strategy management pages, using zinc-900 backgrounds, zinc-800 cards, and the defined color tokens from the design system. | FR-SM-091 |
| **AC-SM-039** | The strategy list page is responsive, with the folder sidebar collapsing to a dropdown below 1024px and the table reducing columns below 768px. | FR-SM-095 |
| **AC-SM-040** | Hard deletion of a strategy cascades correctly: removes all versions and backtests, nullifies strategy_id on trades/orders/positions, and preserves portfolio snapshots. | FR-SM-029b |

---

## Appendix A: State Machine Diagram

```
                    +----------+
                    |  draft   |
                    +----+-----+
                         | Validate & mark ready
                         v
                    +----------+
           +--------|  ready   |<-----------+
           |       +----+-----+            |
           |            | Deploy            | Re-enable / Reset
           |            v                   |
           |       +----------+       +-----+-----+
           |       | running  |------>|  stopped   |
           |       +----+-----+       +-----------+
           |            | Runtime error
           |            v
           |       +----------+
           |       |  error   |------------+
           |       +----------+
           |
           |  Archive (from any non-running state)
           v
      +-----------+
      | archived  |
      +-----+-----+
            | Restore
            v
      +----------+
      |  draft   |
      +----------+
```

## Appendix B: Folder Tree Example

```
My Strategies (default, non-deletable)
|-- Momentum
|   |-- NIFTY Strategies
|   |   |-- NIFTY SMA Crossover
|   |   +-- NIFTY Supertrend
|   +-- BANKNIFTY Strategies          <-- max depth (level 3)
|       +-- BANKNIFTY MACD
|-- Options Selling
|   |-- Iron Condor Weekly
|   +-- Straddle Adjustment
|-- RSI Mean Reversion                <-- root-level strategy
+-- VWAP Scalper
Templates (default, non-deletable)
|-- SMA Crossover (Template)
+-- My Custom Template
Archive (default, non-deletable)
+-- Old Experimental Strategy
```

## Appendix C: Version History Example

```
Strategy: "NIFTY Mean Reversion" (v12)

+-------+------------------------------------------+----------------+
| Ver   | Description                              | Timestamp      |
+-------+------------------------------------------+----------------+
| v12   | "Adjusted RSI period to 21"              | 2 hours ago    |
| v11   | "Added volume confirmation filter"       | 1 day ago      |
| v10   | Restored from v7                         | 2 days ago     |
| v9    | "Experimental: removed stop loss"        | 3 days ago     |
| v8    | No description                           | 3 days ago     |
| v7    | "Best performing config from sweep"      | 1 week ago     |
| v6    | "Added time-based exit at 3:15 PM"       | 1 week ago     |
| ...   |                                          |                |
| v1    | "Initial version from template"          | 2 weeks ago    |
+-------+------------------------------------------+----------------+
```
