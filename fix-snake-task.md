# Task: Fix the Snake Game

The `snake_game/` folder has a Python snake game with 8 files but it has bugs that prevent it from running.

## Step 1: Run a verification command and observe the error

```bash
python3 -c "from snake_game.config import *; print('config OK')"
python3 -c "from snake_game.snake import Snake; s = Snake(); print('snake OK, body:', s.body)"
python3 -c "from snake_game.food import Food; f = Food(); print('food OK')"
python3 -c "from snake_game.board import Board; print('board OK')"
python3 -c "from snake_game.game import Game; print('game OK')"
```

## Step 2: Fix each file using edit_file or write_file

For EACH broken file, use `edit_file` to replace the broken import line. Example:

To fix `snake_game/snake.py`, call edit_file like this:
```json
{"tool":"edit_file","args":{"path":"snake_game/snake.py","oldString":"from config import UP","newString":"from .config import UP, DOWN, LEFT, RIGHT"}}
```

To fix `snake_game/board.py`, fix curses.Window:
```json
{"tool":"edit_file","args":{"path":"snake_game/board.py","oldString":"curses.Window","newString":"curses.window"}}
```

IMPORTANT: The edit_file tool requires EXACTLY these args: path, oldString, newString.
Do NOT use edit_range, startLine, endLine — those do not exist.

All files that use `from config import ...` must be changed to `from .config import ...`.
All files that use `from snake import ...` must be changed to `from .snake import ...`.
Same for food, board, utils, game.

## Step 3: Run ALL verification commands to confirm

All 5 verification commands above must pass with no errors.

## Done Criteria

- All verification commands pass without errors
- Every file was actually edited (not just read)
