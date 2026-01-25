# Market Monitor Dashboard

A Next.js dashboard for managing and visualizing product price data from multiple e-commerce sources in Bangladesh.

## Features

- **CRUD Management**: Sources, Brands, Categories, Subcategories, and Items
- **Analytics**: Price trends and category-level inflation analysis
- **Scrape Logs**: Monitor scraping activity and errors
- **Mobile Responsive**: Optimized for mobile, tablet, and desktop devices

## Tech Stack

- **Framework**: Next.js 15.1 with App Router
- **Styling**: Tailwind CSS 4.0
- **Database**: Supabase (PostgreSQL)
- **Charts**: Recharts
- **Package Manager**: Bun

## Getting Started

### Prerequisites

- Bun installed (`curl -fsSL https://bun.sh/install | bash`)
- Supabase project with the Market Monitor schema

### Installation

1. Clone the repository:
```bash
git clone https://github.com/Saim20/market_monitor.git
cd market_monitor/dashboard
```

2. Install dependencies:
```bash
bun install
```

3. Set up environment variables:
```bash
cp .env.local.example .env.local
```

Edit `.env.local` and add your Supabase credentials:
```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SECRET_KEY=your_supabase_secret_key
```

4. Generate TypeScript types from Supabase:
```bash
bun run gen:types
```

5. Run the development server:
```bash
bun run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Deployment to Vercel

### Method 1: Vercel CLI (Recommended)

1. Install Vercel CLI:
```bash
npm i -g vercel
```

2. Login to Vercel:
```bash
vercel login
```

3. Deploy from the dashboard directory:
```bash
cd dashboard
vercel
```

4. Add environment variables when prompted or later in the Vercel dashboard:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SECRET_KEY`

### Method 2: Vercel Dashboard

1. Push your code to GitHub
2. Go to [vercel.com](https://vercel.com)
3. Click "New Project"
4. Import your GitHub repository
5. Set the root directory to `dashboard`
6. Add environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SECRET_KEY`
7. Click "Deploy"

## Project Structure

```
dashboard/
├── src/
│   ├── app/              # Next.js pages (App Router)
│   │   ├── page.tsx      # Dashboard home
│   │   ├── sources/      # Sources management
│   │   ├── brands/       # Brands management
│   │   ├── categories/   # Categories management
│   │   ├── subcategories/# Subcategories management
│   │   ├── items/        # Items management
│   │   ├── logs/         # Scrape logs viewer
│   │   └── analytics/    # Analytics & charts
│   ├── components/
│   │   ├── ui/          # Reusable UI components
│   │   └── layout/      # Layout components
│   └── lib/
│       ├── supabase.ts  # Supabase client
│       ├── database.types.ts  # Auto-generated types
│       └── utils.ts     # Utility functions
├── package.json
└── next.config.ts
```

## Scripts

- `bun run dev` - Start development server with Turbopack
- `bun run build` - Build for production
- `bun run start` - Start production server
- `bun run lint` - Run ESLint
- `bun run gen:types` - Generate TypeScript types from Supabase schema

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key (public) | Yes |
| `SUPABASE_SECRET_KEY` | Supabase service role key (private) | Yes |

## License

Private - Personal Use Only
