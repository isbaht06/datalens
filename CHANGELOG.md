# Changelog

All notable changes to DataLens are documented here. Versions follow Semantic Versioning.

## [1.0.0] - Initial stable release

### Added
- CSV and XLSX dataset upload, validation, previews, and dataset history.
- Column profiling, statistical analysis, data-quality checks, outliers, trends, and correlations.
- Dataset explorer with searching, filtering, sorting, and pagination.
- Interactive charts and exportable PDF reports.
- Dataset-grounded AI assistant with conversation history (requires Gemini API configuration).
- Automated backend/frontend tests, frontend linting, and production build in GitHub Actions.

### Fixed
- Input-validation and compatibility issues covered by Phase B regression tests.
- Phase C refactoring of Explorer bounds validation, AI aggregation paths, and dataset pagination without changing expected behavior.

### Known limitations
- This is a Node.js/React web application, not a Java application; no executable JAR is provided.
- Local operation requires Node.js and MongoDB connection settings; AI features require a Gemini API key.
- Automated tests use isolated fixtures and mocks; they do not replace a live deployment smoke test.
