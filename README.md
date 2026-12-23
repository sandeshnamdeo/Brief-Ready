# BriefReady

BriefReady turns a client’s project request into a structured brief with requirements, unclear or missing details, and questions to confirm before work begins.

## Current status

This is a local prototype. Mock mode is available for demonstrations. The real Gemini analysis flow and online deployment still need to be verified.

## Features

- Analyze a client request by project category.
- Show confirmed details, unclear points, missing information, and clarification questions.
- Check that confirmed details have exact supporting quotes from the client’s message.
- Save recent analyses in session-specific history.
- Export a brief as a PDF or text file.

## Architecture

- **Frontend:** A single HTML page with its interface and browser-side code. The backend serves it from `backend/public/index.html`.
- **Backend:** Node.js and Express provide the API and serve the frontend.
- **AI:** The server supports mock mode and Gemini mode. The API key is read from the server’s `.env` file.
- **Database:** SQLite stores analysis history. An anonymous cookie keeps each visitor’s history separate.
- **Validation:** Zod checks generated data, and the backend verifies quoted evidence against the original client message.

## Technology

- Node.js and Express
- SQLite with `better-sqlite3`
- Google Gemini API with `@google/genai`
- Zod for validation
- Cookie-based anonymous sessions

No external dataset is currently used. Mock mode makes analysis requests without calling an external AI service.

## Run locally

Use Node.js 24 or later. From the project folder, install the backend packages:

```powershell
npm install --prefix .\backend
