# Development Notes for Note Server

This file contains development notes, design decisions, and TODOs for the `note_server` application.

## Architecture Overview
- Built with Node.js `http` module (no external dependencies).
- Stores notes in `data/notes.json`.
- Routes are defined in `router.js`.
- Handlers in `handlers.js` manage CRUD operations.
- Helper functions in `helpers.js` for parsing requests and formatting responses.

## TODOs
- Implement pagination for `/notes` endpoint.
- Add authentication middleware.
- Write comprehensive integration tests.

## Known Issues
- Concurrency handling for file writes is not yet implemented.
- No validation for tag formats.

## Design Decisions
- Chose plain Node.js to keep the server lightweight.
- Used JSON file storage for simplicity.
- Separated routing and handlers for modularity.
