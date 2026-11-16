# ClassCatch System Overview

## 1. Purpose

ClassCatch is a web application that helps students recover learning after missing class. Teachers organize classes, lessons, materials, assignments, and catch-up content. Students join classes, review published lessons, track assignments, report missed dates, and use generated summaries or photo explanations where AI services are configured.

The system has two role types: `teacher` and `student`. There is no separate administrator role in the current application.

## 2. System at a glance

```text
Web browser
  └─ Angular single-page application (frontend, :4200)
       └─ JSON / multipart HTTP requests with Sanctum bearer token
            └─ Laravel API (backend, :8000)
                 ├─ MySQL or SQLite database
                 ├─ Public/local file storage for lesson materials and photos
                 ├─ Configured AI provider (Gemini or OpenAI)
                 └─ Tesseract OCR for classroom-photo text extraction
```

The Angular frontend owns presentation, navigation, client-side validation, and API calls. Laravel owns authentication, authorization, validation, business rules, file processing, and persistence. Data changes are retrieved through normal HTTP requests; persistent websocket updates are disabled.

## 3. Technology stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | Angular 22, TypeScript 6, RxJS 7 | Single-page interface, routed teacher/student workspaces, API clients |
| Backend | PHP 8.3+, Laravel 13 | REST-style JSON API, validation, access checks, domain operations |
| Authentication | Laravel Sanctum | Personal access tokens sent as bearer tokens |
| Database | MySQL/MariaDB in the documented setup; SQLite is also supported by Laravel configuration | Users, classes, lessons, files, assignments, progress, and evaluation data |
| File processing | PDF Parser, PHPPresentation, Tesseract OCR | Extract lesson text from PDF/PPTX and OCR from images |
| AI | Configurable Gemini or OpenAI provider | Lesson summaries and classroom-photo explanations |
| Browser storage | `localStorage` | Auth session, saved lessons, and recent lesson history |

## 4. Main capabilities

### Teacher

- Create classes and share their unique join codes.
- Review, approve, or reject student join requests.
- View class rosters and assign a Student Representative.
- Create, edit, and delete lessons and learning materials. The assigned representative may also create published recaps for their class.
- Create and manage assignments, including due dates.
- Review, approve, or reject classroom photos uploaded by the assigned representative.
- Generate lesson summaries and photo explanations when AI credentials are configured.
- Browse lessons across classes and review activity in the teacher workspace.

### Student

- Request to join a class using its code and view request status.
- Browse approved classes, lessons, materials, and approved classroom photos.
- Mark assignments as not started, in progress, or completed.
- Record missed class dates and browse matching published catch-up recaps.
- Save lessons and review recent lesson visits.
- View generated lesson summaries and photo explanations.

### Shared

- Role-aware protected pages, login, registration, and logout.
- Responsive layouts, search/filter/sort controls, confirmation dialogs, and toast notifications.
- Authenticated system evaluation submission, results, and export.

## 5. Application structure

### Frontend (`frontend/src/app`)

- `pages/`: landing, login/registration, teacher and student dashboards, class and lesson pages, catch-up, and system evaluation screens.
- `services/`: HTTP API clients, authentication state, teacher/student workspace aggregation, saved/recent lesson state, and realtime placeholder.
- `models/`: TypeScript interfaces for API entities and responses.
- `guards/`: route protection by authentication and role.
- `shared/`: common shell, modals, toast notifications, formatting pipes, and class accent helpers.
- `app.routes.ts`: URL-to-page mapping and route guards.
- `environments/environment.ts`: API base URL configuration (the auth and class services currently also define the local API URL directly).

### Backend (`backend`)

- `routes/api.php`: authenticated API route definitions; registration and login are public and rate limited.
- `app/Http/Controllers/`: endpoint handlers and domain authorization checks.
- `app/Models/`: Eloquent models and relationships.
- `app/Services/`: AI provider selection, OCR, text extraction, summaries, and photo explanations.
- `app/Http/Middleware/`: API request/response behavior, including JSON response handling.
- `database/migrations/`: schema creation and incremental schema changes.
- `storage/app/public`: public-disk file storage; `php artisan storage:link` exposes its public URL path.

## 6. Key workflows and data flow

### Authentication and route access

1. A user registers with a `teacher` or `student` role, or logs in.
2. Laravel validates credentials and returns a Sanctum token and user record.
3. Angular stores the token and cached user in browser local storage.
4. API requests include `Authorization: Bearer <token>`.
5. Angular guards route access for a signed-in user and matching role; Laravel independently checks the authenticated user, role, class membership, ownership, and representative status for protected operations.
6. Logout revokes the current token and clears local session state.

### Class membership

1. A teacher creates a class; Laravel generates a unique class code.
2. A student submits the code. A membership is created with `pending` status.
3. The class teacher approves or rejects the request.
4. Approved members can read class lessons and relevant materials. Pending or rejected members do not receive approved-member access.

### Lessons and materials

1. The class teacher or assigned representative creates a lesson recap for the class. The teacher remains the lesson owner; only the teacher can edit or delete it.
2. The teacher uploads lesson materials (including supported PDF/PPTX source files) through multipart requests.
3. Laravel validates and stores the file, while recording metadata such as original name, MIME type, size, uploader, and storage path.
4. Authorized class users retrieve lesson data and file URLs from the API.
5. The assigned Student Representative may upload classroom photos. Photos remain pending until the teacher approves them; only approved photos are visible to students.

### Catch-up and assignments

- Teachers and assigned representatives may create lesson recaps with a class date, instructions, and publication timestamp. Students report missed dates; the API provides published recaps relevant to the student's approved classes.
- Teachers create assignments for their class, optionally linking a lesson and due date. Students update their own progress. Progress is stored per assignment/student pair.

### AI summary and photo explanation

1. The backend extracts text from the selected PDF/PPTX lesson materials, or uses Tesseract OCR for a classroom photo.
2. The appropriate lesson service passes extracted text to the configured AI provider.
3. Generated content is stored in `ai_summaries` as `summary` or `explanation` and returned through authenticated endpoints.
4. If provider configuration or credentials are missing, generation reports an unavailable service; it does not return fabricated output.

## 7. Data model

| Entity/table | Purpose and relationships |
| --- | --- |
| `users` | Account, email, password hash, role (`teacher` or `student`). |
| `classes` | Teacher-owned class, name, subject, description, unique join code, optional representative. |
| `class_memberships` | Student-to-class relationship with membership status; unique per class/student. Status values used by the application include pending, approved, and rejected. |
| `lessons` | Class lesson with title, description, session date, instructions, publication timestamp, and teacher. |
| `lesson_files` | Material or photo metadata, uploader, storage path, and moderation status. |
| `ai_summaries` | Generated lesson summary or photo explanation linked to a lesson or lesson file. |
| `assignments` | Class assignment, optional lesson, teacher, instructions, and optional due timestamp. |
| `assignment_progress` | Per-student progress for an assignment (`not_started`, `in_progress`, `completed`); unique per assignment/student. |
| `missed_class_dates` | Student-reported missed date for a class; unique per class/student/date. |
| `system_evaluation_responses` | Consent, participant role/reference, JSON responses, comments, and submission timestamp. |
| Laravel support tables | `password_reset_tokens`, `sessions`, `cache`, `jobs`, and Sanctum `personal_access_tokens`. |

Class-owned content generally cascades when its parent is deleted. Evaluation participant references may remain after a user is deleted because the participant foreign key is nullable and uses `nullOnDelete`.

## 8. API overview

All routes below are prefixed with `/api`. Unless identified as public, they require a Sanctum bearer token. Controllers enforce the final access rules; role descriptions below summarize the intended access.

| Method | Endpoint | Purpose / access |
| --- | --- | --- |
| `POST` | `/register` | Create a teacher or student account (public; throttled). |
| `POST` | `/login` | Authenticate and issue token (public; throttled). |
| `POST` | `/logout` | Revoke current token (authenticated). |
| `GET` | `/user` | Return current user (authenticated). |
| `GET`, `POST` | `/classes` | List teacher's classes; create a class (teacher). |
| `POST` | `/classes/join` | Request to join by code (student). |
| `GET` | `/classes/joined` | List classes and membership states (student). |
| `GET` | `/classes/{class}` | Read class details when authorized. |
| `GET` | `/classes/{class}/join-requests` | List requests for an owned class (teacher). |
| `POST` | `/classes/{class}/join-requests/{membership}/approve` | Approve request (teacher). |
| `POST` | `/classes/{class}/join-requests/{membership}/reject` | Reject request (teacher). |
| `GET` | `/classes/{class}/students` | List class students (authorized class teacher). |
| `PUT` | `/classes/{class}/representative` | Assign representative (teacher). |
| `GET`, `POST` | `/classes/{class}/lessons` | List authorized class lessons; create lesson (class teacher or assigned representative). |
| `GET`, `PUT`, `DELETE` | `/lessons/{lesson}` | Read authorized lesson; update/delete owned lesson (teacher for mutation). |
| `GET`, `POST` | `/lessons/{lesson}/files` | List visible files; upload lesson material (teacher for upload). |
| `POST` | `/lessons/{lesson}/photos` | Upload classroom photo (assigned representative). |
| `DELETE` | `/lesson-files/{file}` | Delete a file in a class owned by the teacher. |
| `PATCH` | `/lesson-files/{file}/moderation` | Approve/reject classroom photo (teacher). |
| `POST`, `GET` | `/lessons/{lesson}/summary` | Generate summary (teacher); retrieve summary (authorized user). |
| `POST`, `GET` | `/lesson-files/{file}/explanation` | Generate explanation (teacher or assigned representative); retrieve explanation (authorized user). |
| `POST` | `/classes/{class}/assignments` | Create class assignment (teacher). |
| `GET` | `/assignments` | List assignments available to the authenticated user. |
| `PUT`, `DELETE` | `/assignments/{assignment}` | Update/delete owned assignment (teacher only). |
| `PUT` | `/assignments/{assignment}/progress` | Update own assignment progress (student). |
| `POST` | `/missed-dates` | Report a missed class date (student). |
| `GET` | `/missed-dates` | List missed date records (authenticated; role checks apply). |
| `GET` | `/recaps` | Browse matching published catch-up lessons (student). |
| `POST` | `/system-evaluation` | Submit evaluation (authenticated). |
| `GET` | `/system-evaluation/results` | Read evaluation results (authenticated). |
| `GET` | `/system-evaluation/export` | Export evaluation results (authenticated). |

## 9. Authorization and data visibility

- Registration accepts only the supported teacher/student roles.
- Class creation and lesson/assignment management are restricted to the responsible teacher.
- Student lesson access depends on approved membership in the lesson's class.
- Join requests require teacher review before class access is granted.
- Classroom photo uploads are limited to the assigned representative; pending photos are held for teacher moderation and excluded from student views.
- Assignment progress belongs to the student who updates it.
- The backend repeats authorization checks even where the Angular router hides or protects a page; client-side guards alone are not a security boundary.

## 10. Configuration and running locally

### Requirements

- PHP 8.3+ and Composer
- Node.js and npm
- MySQL/MariaDB (or a configured Laravel-compatible database)
- Tesseract installed and available to the backend for OCR-backed photo explanations
- AI provider API key for generation features

### Backend

From `backend/`, install PHP dependencies, configure `.env`, set database connection values, set `AI_PROVIDER`, `AI_API_KEY`, and optionally `AI_MODEL`, `AI_BASE_URL`, and `AI_TIMEOUT`; then run migrations and serve the API:

```bash
composer install
copy .env.example .env
php artisan key:generate
php artisan migrate
php artisan storage:link
php artisan serve
```

The documented local API address is `http://127.0.0.1:8000`. The checked-in Laravel `.env.example` defaults to SQLite; the project README describes MySQL database `classcatch`. Configure the chosen database explicitly before migrating.

### Frontend

From `frontend/`:

```bash
npm install
npm start
```

The Angular development server defaults to `http://localhost:4200`. The current frontend service API base URLs point to `http://127.0.0.1:8000/api`; update them when deploying to a different backend origin.

### AI and OCR notes

The backend supports `gemini` and `openai` values for `AI_PROVIDER`. The Laravel configuration currently defaults to Gemini (`gemini-3.5-flash`) unless overridden. Provide credentials and a reachable endpoint. Configure the Tesseract binary path if it is not available on the process `PATH`. Generation features depend on both extraction/OCR and provider availability.

## 11. Security and operational notes

- Passwords are hashed by Laravel; password and remember-token attributes are hidden from model serialization.
- Login and registration endpoints are throttled (`5` attempts per minute in the route middleware configuration).
- API routes use bearer-token authentication and server-side authorization checks.
- Uploaded files are validated by the backend and stored under generated storage names; metadata retains the original filename.
- Keep `.env`, AI keys, and database credentials out of source control. Use HTTPS and private secrets management outside local development.
- Browser local storage contains the bearer token and user cache. Saved lessons and recent visits are also local to that browser/profile and are not synchronized across devices.
- Realtime websocket updates are disabled; views refresh through normal API load actions.
- Evaluation response routes require authentication, but the current route declaration does not define a separate administrator role.

## 12. Current boundaries and limitations

- No administrator account or dedicated admin authorization role is defined.
- No real-time websocket subscription is active.
- Saved lessons and recent visits are device/browser-local.
- AI summary and explanation generation depends on external provider access and valid configuration; results are stored once generated.
- Deployment-specific origins, database credentials, storage hosting, Tesseract path, and AI credentials must be configured for the target environment.

## 13. Source of truth

This overview reflects the application structure and routes in `frontend/src/app`, `backend/routes/api.php`, backend models, migrations, and service configuration. If behavior changes, update this document alongside the relevant API or feature documentation.
