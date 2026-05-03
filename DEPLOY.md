# Deployment Guide — Vercel + Supabase

## 1. Set up Supabase

1. Go to [supabase.com](https://supabase.com) and open your project
2. Open the **SQL Editor** 
3. Paste the contents of `supabase/schema.sql` and run it
4. Go to **Settings → API** and copy:
   - `Project URL` (e.g., `https://abc123.supabase.co`)
   - `anon public` key (starts with `eyJ...`)

## 2. Deploy to Vercel

### Option A: Git-based deployment (recommended)
1. Push this project to a GitHub repository
2. Go to [vercel.com](https://vercel.com) → **New Project** → Import your repo
3. Vercel auto-detects Next.js — no build config needed
4. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL` = your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your Supabase anon key
5. Click **Deploy**

### Option B: Vercel CLI
```bash
npm install -g vercel
cd htn-tool
vercel
# Follow prompts, then add env vars in Vercel dashboard
```

## 3. Local Development

```bash
cd htn-tool
npm install

# Copy env template and fill in your keys
cp .env.local.example .env.local
# Edit .env.local with your Supabase credentials

npm run dev
# Open http://localhost:3000
```

## 4. Without Supabase

The tool works fully without Supabase — the "Save to database" button will
log a console warning but all clinical logic, notes, and PDF generation work
independently. Add Supabase credentials when ready.

## Project Structure

```
htn-tool/
├── src/
│   ├── app/
│   │   ├── layout.jsx          # Root layout
│   │   └── page.jsx            # Entry point
│   ├── components/
│   │   ├── HTNApp.jsx          # Main application (Module A + B)
│   │   └── shared/
│   │       └── PatientProfile.jsx  # Reusable profile component
│   ├── lib/
│   │   ├── clinical-logic.js   # All clinical decision rules
│   │   ├── supabase.js         # Supabase client
│   │   └── generate-pdf.js     # Patient handout PDF
│   └── styles/
│       └── globals.css         # Editorial clinical design
├── supabase/
│   └── schema.sql              # Database schema
├── scripts/
│   └── generate_patient_pdf.py # Python PDF generator (alternative)
├── package.json
├── next.config.js
└── .env.local.example
```

## Key Design Decisions

- **No Tailwind** — uses editorial CSS inspired by clinical journals (CMAJ, BMJ)
  to avoid the "AI-generated" look. Muted palette, strong serif headings,
  minimal decoration.

- **Single client component** — both Module A and Module B share state and
  clinical logic in `HTNApp.jsx`. This ensures identical drug curation,
  risk assessment, and BP pathways across both modules.

- **Supabase optional** — the `saveEncounter()` function degrades gracefully
  if Supabase isn't configured. All clinical functionality is client-side.

- **PDF generation is client-side** — opens a styled print view via
  `window.open()`. Users save as PDF via browser print (Ctrl/Cmd+P).
  Alternative: the Python `generate_patient_pdf.py` script produces
  PDFs server-side via reportlab if you want to add an API route later.
