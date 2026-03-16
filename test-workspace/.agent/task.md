__MD_TASK_REF__:.agent/task-reference-snake-game-task.md
# Task: Build a Complete Snake Game in Python

## Objective

Create a fully playable Snake game using Python and the `curses` library (terminal UI, no external dependencies). Organize the code into a clean modular folder structure.

## Project Structure

Create a folder called `snake_game/` with the following files:

```
snake_game/
  __init__.py
  main.py          # Entry point - initializes curses and starts the game loop
  game.py          # Game class - core game loop, tick logic, score tracking
  snake.py         # Snake class - body segments, direction, movement, growth
  food.py          # Food class - random placement, collision with snake check
  board.py         # Board class - dimensions, border drawing, rendering
  config.py        # Constants: speed, board size, initial snake length, colors
  utils.py         # Helper functions: coordinate helpers, direction mapping
```

## Requirements for Each Module

### config.py
- BOARD_WIDTH = 40
- BOARD_HEIGHT = 20
- INITIAL_SNAKE_LENGTH = 3
- INITIAL_SPEED = 10 (ticks per second)
- Direction constants: UP, DOWN, LEFT, RIGHT as (dy, dx) tuples
- Color pair IDs for curses

### utils.py
- `opposite_direction(d)` - returns the opposite of a direction tuple
- `add_coords(a, b)` - adds two (y, x) tuples
- `clamp(val, lo, hi)` - clamps a value to a range

### snake.py - class Snake
- `__init__(start_y, start_x, length)` - creates initial body segments going left from start
- `head` property - returns (y, x) of the head
- `move(direction)` - move one step in direction, return the old tail position
- `grow()` - flag that the next move should not remove the tail
- `collides_with_self()` - returns True if head overlaps any body segment
- `body` - list of (y, x) tuples

### food.py - class Food
- `__init__(board_width, board_height)` - stores bounds
- `spawn(snake_body)` - pick a random position not on the snake
- `position` - current (y, x)

### board.py - class Board
- `__init__(window, width, height)` - stores curses window and dimensions
- `draw_border()` - draw the border using curses
- `draw_snake(snake)` - render snake body on screen
- `draw_food(food)` - render food on screen
- `draw_score(score)` - render score at top
- `clear()` - clear the play area inside the border
- `is_wall(y, x)` - returns True if the coordinate is on/outside the border

### game.py - class Game
- `__init__(window)` - create Snake, Food, Board; set initial state
- `run()` - main game loop: handle input, tick, draw, check collisions
- `handle_input(key)` - map arrow keys to direction changes (prevent 180-degree reversal)
- `tick()` - move snake, check food collision, check wall/self collision
- `game_over(window)` - show final score, wait for keypress, offer restart

### main.py
- `main()` function that sets up curses (cbreak, noecho, keypad, colors)
- Calls `Game(window).run()`
- Wrapped in `curses.wrapper(main)`
- `if __name__ == "__main__"` guard

## Implementation Rules

- Use ONLY Python standard library (`curses`, `random`, `time`)
- Do NOT use `import pygame` or any pip package
- Use ES module style imports between files (relative imports: `from .snake import Snake`)
- Every file must be syntactically valid Python 3.8+
- Add a brief docstring at the top of each file

## Verification Steps

After creating all files, verify the game works:

1. Run: `python3 -c "from snake_game.config import *; print('config OK:', BOARD_WIDTH, BOARD_HEIGHT)"`
2. Run: `python3 -c "from snake_game.snake import Snake; s = Snake(10, 10, 3); print('snake OK:', s.head, len(s.body))"`
3. Run: `python3 -c "from snake_game.food import Food; f = Food(40, 20); f.spawn([(10,10)]); print('food OK:', f.position)"`
4. Run: `python3 -c "from snake_game.utils import opposite_direction, add_coords; print('utils OK:', opposite_direction((0,1)), add_coords((1,2),(3,4)))"`
5. Run: `python3 -m snake_game.main` (should launch the terminal game; press q to quit)

## Done Criteria

- All 8 files exist in `snake_game/`
- Each verification command above passes without error
- The game launches and is playable with arrow keys
- Score increments when food is eaten
- Game ends on wall or self collision
- Game over screen shows final score