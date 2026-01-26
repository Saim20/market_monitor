# Market Monitor Dashboard - AI Coding Instructions

## Project Overview
Next.js 15 dashboard for tracking e-commerce product prices across Bangladesh. Uses Supabase for PostgreSQL data, Server Components for data fetching, and client components for interactivity.

## Architecture & Data Flow

### Database Structure
- **Core entities**: `sources` → `items` ← `brands`, `subcategories` ← `categories`
- **Price data**: `daily_entries` (time-series with `normalized_price` per item)
- **Monitoring**: `scrape_logs` (track scraper activity/errors)
- **Views**: `items_full`, `latest_prices` (pre-joined denormalized data)

### Supabase Client Pattern
```typescript
// Client-side (RLS policies apply)
import { supabase } from "@/lib/supabase";

// Server-side admin access (use cautiously)
import { supabaseAdmin } from "@/lib/supabase";
```
- Use `supabase` for all client components and most server components
- Only use `supabaseAdmin` when bypassing RLS is necessary and safe
- Type safety via generated `database.types.ts` - regenerate after schema changes

### Server vs Client Component Split
**Server Components** (default, use for data fetching):
- [src/app/page.tsx](src/app/page.tsx) - Dashboard stats with `async` functions
- Direct `supabase.from().select()` calls at top level

**Client Components** (when needed):
- Pages with forms, filters, modals: [src/app/items/page.tsx](src/app/items/page.tsx)
- Must have `"use client"` directive
- Use `useEffect` + state for data fetching
- All [src/components/](src/components/) are client components

## Development Workflow

### Commands (using Bun, not npm/yarn)
```bash
bun run dev          # Start dev server with Turbopack
bun run build        # Production build
bun run gen:types    # Regenerate database.types.ts from Supabase schema
bun install <pkg>    # Add dependencies
```

### Type Generation Flow
1. Update Supabase schema
2. Run `bun run gen:types` to update [src/lib/database.types.ts](src/lib/database.types.ts)
3. Export new types in [src/lib/index.ts](src/lib/index.ts): `export type NewType = Tables<"new_table">`
4. Import as needed: `import type { NewType } from "@/lib"`

### Environment Variables
Required in `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SECRET_KEY=         # Optional, for admin operations
```

## Code Conventions

### Styling System
- **Tailwind v4** with CSS variables for theming
- Dark theme enforced via `className="dark"` in [src/app/layout.tsx](src/app/layout.tsx)
- HSL color system defined in [src/app/globals.css](src/app/globals.css)
- Use `cn()` utility from [src/lib/utils.ts](src/lib/utils.ts) for conditional classes

### Component Patterns

**CRUD Pages** (see [src/app/items/page.tsx](src/app/items/page.tsx) as canonical example):
1. Client component with local state for data + filters
2. `fetchData()` fetches all related entities via `Promise.all()`
3. `useEffect` for filtering local state (search, dropdown filters)
4. Modal-based create/edit with shared `formData` state
5. Inline delete with optimistic updates

**UI Components** ([src/components/ui/](src/components/ui/)):
- Custom components, NOT shadcn/ui (despite similar patterns)
- All accept `className` prop and use `cn()` for merging
- Icons from `lucide-react`
- See [src/components/ui/table.tsx](src/components/ui/table.tsx) for composable API pattern

**Data Fetching Joins**:
```typescript
// Fetch with relations - note nested select syntax
const { data } = await supabase
  .from("items")
  .select("*, sources(*), brands(*), subcategories(*, categories(*))")
  .eq("is_active", true);
```

### Formatting Utilities
```typescript
formatDate(date)       // "Jan 27, 2026"
formatDateTime(date)   // "Jan 27, 2026, 02:30 PM"
formatPrice(price)     // "৳123.45" (Bangladeshi Taka)
```

## Navigation & Routing
- App Router with pages in [src/app/](src/app/)
- Layout with persistent sidebar ([src/components/layout/sidebar.tsx](src/components/layout/sidebar.tsx))
- Mobile: Collapsible header ([src/components/layout/mobile-header.tsx](src/components/layout/mobile-header.tsx))
- Navigation defined in `sidebar.tsx` - update for new pages

## Analytics Implementation
[src/app/analytics/page.tsx](src/app/analytics/page.tsx) shows complex patterns:
- Category-level inflation calculation (30-day rolling window)
- Price history charts with Recharts
- Aggregation queries on `daily_entries` table
- Time range filtering (`7d`, `30d`, `90d`, `all`)

## Common Pitfalls
- **Don't use npm/yarn** - this project uses Bun exclusively
- **Import path aliases** - always use `@/*` for `src/*` imports
- **Type imports** - use `import type { }` for type-only imports
- **Supabase select syntax** - nested relations use parentheses: `table(*, related(*))`
- **Client components** - must add `"use client"` if using hooks or event handlers
