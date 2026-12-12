# DataLens v1.0.0 â€” Release notes

## Features
- CSV/XLSX upload, dataset previews, profiling and history.
- Statistical analysis, quality checks, outliers, trends and correlations.
- Dataset Explorer, interactive visualizations, PDF reporting and AI Data Assistant.

## Fixes
- Phase B regression fixes and Phase C behavior-preserving refactoring, verified with automated tests.

## Known issues and requirements
- A Java executable JAR is not applicable: DataLens is a React/Node.js web application. Confirm the alternative deliverable with the instructor.
- MongoDB connection settings are required; Gemini API key is needed for AI functionality.
- A live installation/deployment smoke test should be performed before calling the release production-ready.

## Run locally (Node.js 24)
1. Clone the repository and check out tag `v1.0.0`.
2. Copy `server/.env.example` to `server/.env` and configure MongoDB and optional Gemini settings. Do not publish secrets.
3. In `server`: `npm ci` then `npm start`.
4. Copy `client/.env.example` to `client/.env`; in `client`: `npm ci` then `npm run dev`.
5. Open `http://localhost:5173` (default Vite address).

## Verify
- Backend: `cd server && npm test`
- Frontend: `cd client && npm test && npm run lint && npm run build`
- GitHub Actions workflow: `.github/workflows/build.yml`

## Release artifact
- GitHub Actions uploads `datalens-client-dist`, the compiled frontend only. This is not a standalone full-stack executable.
- GitHub's automatic source ZIP for tag `v1.0.0` contains both frontend and backend; install/configure dependencies as above.
