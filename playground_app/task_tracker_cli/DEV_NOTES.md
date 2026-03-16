# Development Notes for Task Tracker CLI

## Overview
This document captures design decisions, usage examples, and troubleshooting steps for the Task Tracker CLI application.

## Design Decisions
- **Persistence**: Tasks are stored in `data/tasks.json` using a simple JSON file. This avoids external dependencies and keeps the app lightweight.
- **ID Management**: IDs are auto-incremented and never reused to maintain referential integrity.
- **Command Parsing**: Manual argument parsing is used to keep dependencies to a minimum. Each command validates its inputs and provides clear error messages.
- **Testing**: Unit tests cover core functionality (`store`, `task`, `formatter`, `validators`). Integration tests simulate real CLI usage.

## Usage Examples
```bash
# Add a task with high priority and a category
node src/index.js add "Fix login bug" --priority high --category bugs

# List pending tasks sorted by priority
node src/index.js list --filter pending --sort priority

# Mark a task as done
node src/index.js done 3

# Export tasks to CSV
node src/index.js export --format csv > tasks.csv
```

## Troubleshooting
- **Invalid JSON in `tasks.json`**: Delete or rename the file to reset the task list.
- **Command Errors**: Run `node src/index.js help` for usage details.
- **Test Failures**: Ensure Node.js version >= 14 and run `npm test` from the project root.

## Future Improvements
- Add interactive mode for easier task management.
- Implement task tagging and advanced filtering.
- Migrate to a database for scalability.
