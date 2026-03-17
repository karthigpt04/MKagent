# Task: Build a Snake Game in Python

Build a complete terminal-based Snake game using Python and the `curses` library.

## Project Structure

Create all files inside a `snake_game/` folder:

```
snake_game/
  main.py
  config.py
  snake.py
  food.py
  board.py
  game.py
  utils.py
  __init__.py
```

## File Specifications

### config.py
- Game constants: `BOARD_WIDTH = 40`, `BOARD_HEIGHT = 20`, `INITIAL_SPEED = 100` (ms)
- Direction constants: `UP`, `DOWN`, `LEFT`, `RIGHT` as (dy, dx) tuples
- Color pair IDs for curses

### snake.py
- `Snake` class with:
  - `body`: list of (y, x) positions, head is index 0
  - `direction`: current direction tuple
  - `grow()`: add segment on next move
  - `move()`: advance head, pop tail (unless growing)
  - `collides_with_self()`: return True if head overlaps body
  - `collides_with_wall(height, width)`: return True if head is out of bounds

### food.py
- `Food` class with:
  - `position`: (y, x) tuple
  - `respawn(snake_body, height, width)`: place food at random position not on the snake

### board.py
- `Board` class with:
  - `draw(stdscr, snake, food, score)`: render the border, snake body, food, and score
  - Use curses color pairs for snake (green), food (red), border (white)

### game.py
- `Game` class — main game logic:
  - `__init__()`: create Snake, Food, set score = 0
  - `handle_input(key)`: update snake direction (prevent 180-degree reversal)
  - `update()`: move snake, check collisions, check food eaten, update score
  - `is_game_over()`: return True if snake hit wall or itself
  - `run(stdscr)`: main game loop using `curses.wrapper`

### main.py
- Entry point: `curses.wrapper(main)` that creates and runs the Game
- Setup: `curses.curs_set(0)`, `curses.init_pair()` for colors, `stdscr.nodelay(True)`, `stdscr.timeout(INITIAL_SPEED)`

### utils.py
- `format_score(score)`: return formatted score string
- `get_opposite_direction(direction)`: return the opposite direction tuple

### __init__.py
- Empty or minimal package init

## Verification

Run these commands to verify the game works:

```bash
cd snake_game && python3 -c "from config import *; print('config OK')"
cd snake_game && python3 -c "from snake import Snake; s = Snake(); print('snake OK, body:', s.body)"
cd snake_game && python3 -c "from food import Food; f = Food(); print('food OK')"
cd snake_game && python3 -c "from utils import format_score; print(format_score(42))"
```

## Done Criteria

- All 8 Python files exist in `snake_game/`
- Each module is importable without errors
- `main.py` can be launched with `python3 snake_game/main.py` (runs the curses game)
- Snake moves, eats food, grows, score increments, game over on collision
