# mini-bi

Mini Business Intelligence Dashboard

## 1. Project Overview

mini-bi เป็นโปรเจกต์ระบบ Business Intelligence (BI) สำหรับพัฒนาเว็บไซต์วิเคราะห์และจัดการข้อมูล โดยแยกการทำงานออกเป็น Frontend และ Backend API พร้อมใช้ Neon PostgreSQL เป็นฐานข้อมูล

Repository: https://github.com/yumm7200-gif/mini-bi

## 2. Project Structure

```text
mini-bi/
│
├── .gitignore
├── .env.example
├── README.md
│
├── api/
│   ├── package.json
│   ├── package-lock.json
│   ├── server.js
│   ├── schema.sql
│   └── test.js
│
└── frontend/
    ├── index.html
    ├── fluent-buttons.css
    ├── css/
    │   ├── base.css
    │   ├── layout.css
    │   └── theme.css
    └── js/
        ├── core.js
        ├── model-dax.js
        ├── canvas.js
        ├── welcome.js
        └── db.js
```

### File Responsibilities

| File | Description |
|---|---|
| api/ | Backend API |
| api/server.js | Backend entry point |
| api/package.json | Dependencies and scripts |
| api/package-lock.json | Dependency version lock |
| api/schema.sql | Database schema |
| api/test.js | API tests |
| frontend/ | Frontend interface |
| frontend/index.html | Main HTML shell |
| frontend/fluent-buttons.css | Fluent UI button styles (shared, no duplication) |
| frontend/css/base.css | Base styles and generic layout |
| frontend/css/layout.css | Power BI-style ribbon, panes, tabs, and canvas layout |
| frontend/css/theme.css | App button overrides, dark theme tokens, and welcome screen |
| frontend/js/core.js | Core state, IndexedDB, data import/export, filters, and charts |
| frontend/js/model-dax.js | Data model, DAX parser/evaluator, TMDL, PDF export, and panes |
| frontend/js/canvas.js | Interactive Canvas view and presentation mode |
| frontend/js/welcome.js | Welcome screen drag-and-drop and recent file list |
| frontend/js/db.js | Backend API loader (`#dbload`) |
| .env.example | Environment configuration template |
| .env | Actual environment configuration (not committed) |

## 3. Requirements

- Windows
- Node.js and npm
- Neon PostgreSQL account
- Modern web browser (Chrome or Edge)

Git is optional for running the project. GitHub Web Upload can be used to manage source files.

## 4. Installation

Open CMD and navigate to the project directory.

```cmd
cd mini-bi
```

Navigate to the API directory.

```cmd
cd api
```

Install dependencies.

```cmd
npm install
```

Dependencies are installed according to package.json and package-lock.json.

## 5. Environment Configuration

Create a `.env` file in the location expected by the backend configuration.

Example configuration:

```env
APP_ENV=dev

DATABASE_URL_DEV=postgresql://USER:PASSWORD@HOST/DB?sslmode=require

DATABASE_URL_PROD=postgresql://USER:PASSWORD@HOST/DB?sslmode=require

CORS_ORIGINS=http://localhost:5500

PORT=3000

# API_KEY=
```

### Environment Variables

| Variable | Purpose |
|---|---|
| APP_ENV | Select development or production environment |
| DATABASE_URL_DEV | Development database connection |
| DATABASE_URL_PROD | Production database connection |
| CORS_ORIGINS | Allowed frontend origins (comma-separated) |
| PORT | Backend HTTP server port (default: `3000`) |
| API_KEY | Optional server-to-server key checked via `x-api-key` header (skipped on `/api/health`) |

### Neon Database Configuration

- Development: Use the Neon `dev` branch.
- Production: Use the Neon `main` branch.
- Use the appropriate pooled connection string.
- Require SSL using `sslmode=require`.
- Never commit actual database credentials.

The actual environment variable names and loading behavior must match `api/server.js`.

## 6. Running the Backend

From the `api` directory:

```cmd
npm start
```

Keep the terminal running while using the application.

Expected local API address:

```text
http://localhost:3000
```

## 7. API Health Check

Open the following URL in a browser:

http://localhost:3000/api/health

Previously verified development response:

```json
{
  "ok": true,
  "env": "dev"
}
```

## 8. Running API Tests

Open another CMD window.

Navigate to the API directory and execute:

```cmd
node test.js
```

Previously verified result:

```text
all API tests passed
```

## 9. Running the Frontend

Open:

```text
frontend/index.html
```

using Chrome or Microsoft Edge.

Note: Directly opening the HTML file uses the `file://` protocol. If API requests are blocked by CORS or browser restrictions, serve the frontend through a local HTTP server and configure CORS_ORIGINS accordingly.

## 10. Development and Production

### Development (DEV)

- Used for development and testing.
- Connects to the Neon `dev` branch.
- Avoid using production data for experiments.

### Production (PROD)

- Used for the actual deployed application.
- Connects to the Neon `main` branch.
- Production credentials must be stored in the hosting environment, not in source code.

## 11. Security

The following files and directories must not be committed:

```text
.env
.env.*
node_modules/
*.log
```

Exception:

```text
!.env.example
```

Never expose:

- Database passwords
- Neon connection strings
- API secrets
- Authentication secrets

## 12. Current Project Status

Verified:

- Backend dependencies installed.
- Backend server started successfully.
- API health endpoint responded successfully.
- API tests passed.
- Frontend HTML opened successfully.
- Backend and frontend source files uploaded to GitHub.

Not yet fully verified:

- Frontend-to-Backend integration.
- Complete database operations through the frontend.
- Production deployment.
- Full end-to-end application testing.

## 13. Instructions for AI Agents

When continuing development:

1. Inspect the existing repository before modifying files.
2. Read `api/package.json` and `api/server.js` first.
3. Understand the current API routes and database configuration.
4. Preserve the existing project structure unless a change is necessary.
5. Do not expose or request actual `.env` credentials.
6. Do not overwrite existing working functionality without checking dependencies.
7. Test changes before considering a task complete.
8. Explain modified files and provide clear instructions for running the project.

Repository:

https://github.com/yumm7200-gif/mini-bi
