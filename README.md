# StayNest: Hostel & PG Accommodation Platform

A web app where students find and book hostels and PGs, owners list and manage their properties, and an administrator reviews listings and monitors the platform.

- **Frontend:** React 18, TypeScript, Tailwind CSS, React Router, Axios (Vite)
- **Backend:** Python, FastAPI, SQLAlchemy 2, Pydantic 2
- **Database:** SQLite (a single file, created automatically)
- **Auth:** JWT bearer tokens, bcrypt password hashing, role-based access (student, owner, admin)

## Prerequisites

- Python 3.11 or newer
- Node.js 18 or newer (with npm)

## 1. Start the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows (PowerShell): .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env               # optional; every setting has a working default
```

Create the administrator account (there is no public admin sign-up and no built-in admin password):

```bash
python -m app.cli create-admin
```

You will be asked for name, email, phone and a password (typed hidden, entered twice). You can also pass `--name`, `--email` and `--phone` as flags, or set `ADMIN_PASSWORD` in the environment for scripted setups.

Optional: load demo data (owners, students, properties, rooms and bookings in different states):

```bash
python -m app.seed                 # add --reset to wipe the database first
```

Demo accounts all use the password `Password123` (change it with `SEED_PASSWORD` in `.env`):
`owner1@example.com`, `owner2@example.com`, `student1@example.com`, `student2@example.com`, `student3@example.com`.
The seed script never creates an administrator.

Run the API:

```bash
uvicorn app.main:app --reload --port 8000
```

The database file (`backend/staynest.db`) and its tables are created on first start. Interactive API docs are at http://127.0.0.1:8000/docs.

## 2. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. In development Vite proxies `/api` and `/uploads` to the backend on port 8000, so no CORS setup is needed.

## 3. Run the tests

```bash
cd backend
source .venv/bin/activate
pytest
```

The suite uses a temporary database and upload folder, so it never touches your real data. It covers registration and login, role permissions, property approval, search filters, image upload, booking approval and cancellation, bed counts and overbooking prevention, and the admin operations.

To type-check the frontend: `cd frontend && npm run typecheck`. To produce a production build: `npm run build` (output in `frontend/dist`).

## How a typical session works

1. Sign in as the administrator you created.
2. Register an owner account at `/register` (choose "Property owner"), add a property with rooms and photos. It is "Awaiting review".
3. As admin, open **Admin > Listings** and approve it. It now appears in **Browse stays**.
4. Register a student, open the property, and request a room.
5. As the owner, open **Booking requests** and approve it. The room's free beds drop. Cancelling the approved booking gives them back.

## Project layout

```
backend/
  app/
    main.py            app setup, CORS, error format, static /uploads
    config.py          settings from environment / .env
    database.py        engine, sessions, SQLite pragmas (foreign keys, WAL)
    models.py          tables, constraints and indexes
    schemas.py         Pydantic request/response models and validation
    security.py        bcrypt + JWT helpers
    deps.py            current-user and role dependencies
    routers/           auth, users, properties, rooms, owner, bookings, admin
    services/          booking workflow (transactions), property helpers, image storage
    cli.py             init-db, create-admin
    seed.py            demo data
  tests/               pytest suite
frontend/
  src/
    pages/             Landing, Login, Register, PropertyList, PropertyDetail,
                       StudentDashboard, OwnerDashboard, OwnerBookings,
                       PropertyForm (add/edit), AdminDashboard, Profile, NotFound
    components/        Layout, route guard, property card, forms, dialogs
    context/           auth and toast state
    api.ts             Axios client and typed API functions
```

## API summary

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Profile | `PATCH /api/users/me`, `POST /api/users/me/password` |
| Public | `GET /api/properties` (filters below), `GET /api/properties/cities`, `GET /api/properties/{id}` |
| Owner | `GET /api/owner/properties`, `GET /api/owner/stats`, `GET /api/owner/bookings`, `POST/PUT/DELETE /api/properties[/{id}]`, `POST/DELETE /api/properties/{id}/images`, `POST /api/properties/{id}/rooms`, `PUT/DELETE /api/rooms/{id}` |
| Bookings | `POST /api/bookings`, `GET /api/bookings/mine`, `POST /api/bookings/{id}/approve`, `/reject`, `/cancel` |
| Admin | `GET /api/admin/stats`, `GET/PATCH /api/admin/users`, `GET /api/admin/properties`, `POST /api/admin/properties/{id}/approve`, `/reject`, `DELETE /api/admin/properties/{id}`, `GET /api/admin/bookings` |

Search filters on `GET /api/properties`: `q`, `city`, `property_type`, `min_rent`, `max_rent`, `food_available`, `room_type`, `available_only`, `sort` (`newest`, `price_asc`, `price_desc`), `page`, `page_size`. Rent, room type and availability filters are applied to the same room, so "double room under ₹7,000" only matches properties that have such a room.

## Design decisions where the BRD left room

- **Bed accounting.** Pending requests do not hold beds; approving does. Approval claims beds and flips the booking status in one transaction using conditional `UPDATE`s, so two simultaneous approvals can never exceed capacity. Cancelling an approved booking returns its beds in the same way, and cancelling twice cannot return them twice. Rejected and cancelled bookings never occupy capacity.
- **No redundant fields.** A property's "starting rent", "available beds" and "availability" are derived from its rooms. A booking links to a room only; its property is reached through the room.
- **Who can cancel.** Students can cancel their own pending or approved bookings. Owners can cancel approved bookings and reject pending ones.
- **Editing rooms.** Total beds can't be reduced below the beds already taken by approved bookings. A property must keep at least one room type, and a room type can't be removed while it has pending or approved bookings.
- **Editing listings.** Editing a rejected listing resubmits it for review. Editing an approved listing keeps it live.
- **Deleting.** An owner can't delete a property that has pending or approved bookings. When an administrator removes a listing, its rooms, photos and booking requests are deleted with it.
- **Suspending users.** Admins can suspend and reactivate students and owners (not themselves or other admins). Suspended users can't sign in and existing tokens stop working.
- **Images.** JPG, PNG and WebP up to 5 MB, at most 10 per property. Files are checked by content, not just extension, and stored under `backend/uploads` with random names. Paths are saved in the database.
- **Secrets.** If `SECRET_KEY` is not set, a random key is generated once into `backend/.secret_key` (git-ignored).

## Troubleshooting

- **"Cannot reach the server" in the browser:** the backend isn't running on port 8000.
- **Images don't show:** run the frontend through `npm run dev` (it proxies `/uploads`), or set `VITE_API_URL` in `frontend/.env` if the API is on another origin.
- **Locked database:** only one backend process should use the SQLite file at a time.
- **Start fresh:** stop the backend and delete `backend/staynest.db` and the contents of `backend/uploads/`.
