# ClassCatch

ClassCatch is a web app for helping students catch up on lessons they missed. Teachers manage classes, publish dated lesson recaps and materials, review student-submitted classroom photos, and assign tasks. Students request to join classes, record missed class dates, read published recaps, and track task progress.

## Stack

- **Frontend:** Angular 22, served locally at `http://localhost:4200`
- **Backend:** Laravel 13 API, served locally at `http://127.0.0.1:8000`
- **Database:** MySQL or MariaDB
- **Authentication:** Laravel Sanctum bearer tokens
- **AI:** Configurable provider for lesson summaries and classroom-photo explanations; Gemini is the default provider

## Requirements

- PHP 8.3 or newer and Composer
- Node.js and npm
- MySQL or MariaDB
- Tesseract OCR for photo text extraction (optional; configure its executable path when needed)
- An API key for the configured AI provider to use AI generation

## Local setup

### 1. Configure the backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Create a MySQL database named `classcatch`, then set the database credentials in `backend/.env`. The example configuration uses `127.0.0.1:3306`, database `classcatch`, user `root`, and an empty password; change these values to match your local database.

Run the migrations and start the API:

```bash
php artisan migrate
php artisan serve
```

Start a queue worker in another backend terminal so AI summaries and photo explanations can finish in the background:

```bash
php artisan queue:work --timeout=120
```

The worker uses the configured Laravel queue connection (`database` by default). Requests return a generation ID and the frontend checks its status while the worker processes the request.

The API is available at `http://127.0.0.1:8000/api`. Uploaded files use Laravel's configured filesystem disk. To serve locally uploaded public files, run `php artisan storage:link` and ensure the application's filesystem configuration uses the public disk.

### 2. Configure the frontend

In a second terminal:

```bash
cd frontend
npm install
npm start
```

The frontend is available at `http://localhost:4200`. Its API base URL is currently set in `frontend/src/environments/environment.ts` to `http://127.0.0.1:8000/api`; update it if the backend runs at another address.

## Optional AI and OCR configuration

Set the following in `backend/.env` to enable AI generation. The provider, model, and base URL defaults are configured in `backend/config/ai.php` (Gemini defaults). Use values appropriate for your provider.

```env
AI_PROVIDER=gemini
AI_API_KEY=
AI_MODEL=gemini-3.5-flash
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
AI_TIMEOUT=60
```

AI generation returns an unavailable response when credentials are missing; it does not create placeholder output. For OCR, set `TESSERACT_BINARY` to the Tesseract executable path if it is not discoverable on the system `PATH`.

## Main capabilities

- Teacher and student accounts with role-based access.
- Teacher-managed classes, join requests, rosters, and Student Representative assignment.
- Dated lessons and recaps, lesson files, and moderated classroom photos.
- Student missed-date reporting, recap discovery, and assignment progress tracking.
- AI-generated lesson summaries and classroom-photo explanations when configured.
- System evaluation form and restricted results/export endpoints.

## API overview

All endpoints use the `/api` prefix. Registration and login are public; the remaining routes require Sanctum authentication. Controllers enforce role, membership, and ownership permissions.

| Area | Routes |
| --- | --- |
| Authentication | `POST /register`, `POST /login`, `POST /logout`, `GET /user` |
| Classes and membership | `GET/POST /classes`, `GET/PUT /classes/{class}`, `POST /classes/join`, `GET /classes/joined`, `GET /classes/{class}/students`, `PUT /classes/{class}/representative` |
| Join requests | `GET /classes/{class}/join-requests`, `POST /classes/{class}/join-requests/{membership}/approve`, `POST /classes/{class}/join-requests/{membership}/reject` |
| Lessons and files | `GET/POST /classes/{class}/lessons`, `GET/PUT/DELETE /lessons/{lesson}`, `GET/POST /lessons/{lesson}/files`, `POST /lessons/{lesson}/photos`, `DELETE /lesson-files/{file}`, `PATCH /lesson-files/{file}/moderation` |
| Summaries and explanations | `GET /lessons/{lesson}/summary`, `POST /lessons/{lesson}/summary` (queued), `GET/POST /lesson-files/{file}/explanation`, `GET /ai-generations/{generation}` |
| Assignments and catch-up | `GET /assignments`, `POST /classes/{class}/assignments`, `PUT/DELETE /assignments/{assignment}`, `PUT /assignments/{assignment}/progress`, `GET/POST /missed-dates`, `GET /recaps` |
| System evaluation | `POST/PUT /system-evaluation`, `GET /system-evaluation/mine`, `GET /system-evaluation/results`, `GET /system-evaluation/export` |

## Useful commands

```bash
# Backend, from backend/
php artisan route:list --path=api
php artisan test

# Frontend, from frontend/
npm start
npm run build
npm test
```

The frontend currently calls the API directly; real-time websocket updates are not required for normal page use.
