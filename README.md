# DataLens – AI-Powered Data Intelligence Platform

[![Build and Test](https://github.com/isbaht06/datalens/actions/workflows/build.yml/badge.svg?branch=release%2F1.0.0)](https://github.com/isbaht06/datalens/actions/workflows/build.yml)


Web app that turns real CSV/XLSX datasets into validated previews, statistics, data-quality checks, patterns, interactive charts, dataset-grounded AI answers and downloadable PDF reports. SCD end-semester project (Air University, Islamabad).

See PROGRESS.md for current status.

## Stack

- Client: React, Vite, Tailwind CSS, React Router, Axios, Recharts
- Server: Node.js, Express, Multer, PapaParse, SheetJS, simple-statistics
- Data and AI: MongoDB Atlas (Mongoose), Gemini (server-side), jsPDF

## Run locally (Windows)

1. Server: copy `server/.env.example` to `server/.env`, then in `server` run `npm install` and `npm run dev` (http://localhost:5000)
2. Client: copy `client/.env.example` to `client/.env`, then in `client` run `npm install` and `npm run dev` (http://localhost:5173)
3. Server tests: in `server` run `npm test`
