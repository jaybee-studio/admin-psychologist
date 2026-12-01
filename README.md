# Namuun Management System

Separate admin dashboard for the Namuun psychologist website.

## Stack
- React + Vite
- Supabase Auth
- Supabase PostgreSQL (RLS required)
- GitHub Pages deployment

## Current status
The first dashboard scaffold is in place:
- Admin login screen (username label: `Namuun`)
- Supabase password authentication
- Admin role/profile verification
- Responsive dashboard shell and navigation
- Dashboard metrics and pending-booking list wired to Supabase tables

The app intentionally fails closed if Supabase is not configured. It does not contain a hard-coded password or a client-side password check.

## Authentication setup
1. Create a Supabase project for Namuun (or confirm the existing project to reuse).
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Create the first Supabase Auth user in the Supabase dashboard using the internal email `namuun-admin@namuun.local` and the administrator's chosen password. Disable email confirmation for this internal username-based account if your project policy allows it.
4. Insert a matching row into `public.profiles` using the Auth user's UUID, with `role = 'super_admin'` and `is_active = true`.
5. Do not place the password, service-role key, or database password in this repository.

The login form accepts the username `Namuun` and authenticates it against the configured internal Auth email. The password is entered at sign-in and is never stored in source code.

## Local development
```bash
npm install
cp .env.example .env.local
npm run dev
```

## Build
```bash
npm run build
```

## GitHub Pages
Configure the repository Pages workflow/build to publish the Vite `dist` directory. The Vite base path is set to `/admin-psychologist/`.

## Important
This is the initial UI/auth scaffold, not a production-ready booking platform yet. Calendar, client management, full booking workflows, notification delivery, and reporting are the next implementation stages. Do not expose private client or clinical information until the database schema, RLS policies, and server-side booking functions have been reviewed and tested.
