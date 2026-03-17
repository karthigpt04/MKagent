# Code Review: snake_game/

## Bugs and Edge Cases

### snake_game/__init__.py
- No bugs found. Simple package initialization file.

### snake_game/__main__.py
- **Line 3**: `import curses` - Missing try/except for curses import error handling. If curses is not available (non-Unix systems), the error is cryptic.
- **Line 4**: `from .game import Game` - Relative import may fail if package is run incorrectly. Should use absolute import for robustness.

### snake_game/board.py
- **Line 17**: `COLO` typo - Should be `COLOR_PAIR_SNAKE`. Causes NameError at runtime.
- **Line 18**: `COLO` typo - Should be `COLOR_PAIR_FOOD`. Causes NameError at runtime.
- **Line 21**: `COLO` typo - Should be `COLOR_PAIR_SCORE`. Causes NameError at runtime.
- **Line 25**: `COLO` typo - Should be `COLOR_PAIR_TEXT`. Causes NameError at runtime.
- **Line 91**: Using `'*'` character for food - Inconsistent with snake rendering which uses `curses.ACS_BLOCK`. Should use consistent curses ACS characters.
- **Line 94**: `curses.has_colors()` may return False - No fallback for terminals without color support. Score may be unreadable.
- **Line 100**: `BOARD_WIDTH - 10` may cause negative padding if BOARD_WIDTH is small. Should validate before using as column index.

### snake_game/config.py
- No bugs found. Constants are defined correctly.

### snake_game/food.py
- **Line 14**: `self._position = (0, 0)` - Initialization is immediately overwritten by `respawn([])`. Wasteful assignment.
- **Line 34**: `random.randint(1, height - 2)` - Off-by-one error. Valid range should be 0 to height-1, but using 1 to height-2 excludes first and last rows. Food may not appear at edges.
- **Line 35**: `random.randint(1, width - 2)` - Same off-by-one error for width. Excludes first and last columns.

### snake_game/game.py
- **Line 9**: `from .utils import get_opposite_direction` - Typo: `get_opposite_direction` should be `get_opposite_direction`. Function does not exist in utils.py, will cause ImportError.
- **Line 40**: `self.direction = (0, 0)` - Snake starts with no direction. Movement will not work until key is pressed. May cause confusion.
- **Line 43, 66, 81**: `self._handle_input(stdscr)` - Missing try/except for curses errors (getch, nodelay, etc.). If curses fails, entire game crashes.
- **Line 52**: `get_opposite_direction(self.direction)` - Typo in function name. Will cause NameError.
- **Line 89**: `self._game_over()` - Missing exception handling. If _game_over raises, game may crash without cleanup.
- **Line 97**: `stdscr.erase()` - If stdscr is None or closed, will raise AttributeError. No validation.

### snake_game/main.py
- **Line 3**: `from .game import Game` - Relative import may fail if package is run incorrectly. Should use absolute import for robustness.
- **Line 6**: `game.run()` - Missing exception handling. If Game.run() raises, no graceful error message.

### snake_game/snake.py
- **Line 25**: `self._body = [(0, 0)] * length` - Critical bug! Creates list with same tuple reference repeated. All positions point to same object, causing shared state.
- **Line 30**: `self._body = [self._head] * length` - Same bug. All body elements reference same head tuple.
- **Line 34**: `self._body = [self._head] + [(0, 0)] * (length - 1)` - Still creates shared references for tail elements.
- **Line 47**: `self._body = new_body` - No validation for snake position. Snake could be placed outside board boundaries.
- **Line 47**: `self._body = new_body` - No check for snake overlapping with food. Could cause logic errors.

### snake_game/utils.py
- **Line 5**: `def get_keypress(keycode):` - Function defined but never used. Dead code. Should be removed to reduce confusion.
- **Line 9**: `def get_opposite_direction(direction):` - Typo in docstring: `get_opposite` should be `get_opposite`. Minor documentation issue.
- **Line 14**: `return (UP, DOWN, LEFT, RIGHT)[direction]` - `direction` parameter is a string (e.g. 'UP') but being used as list index. Will cause TypeError.

## Suggested Improvements

### High Priority
- **Fix typos in board.py**: `COLO` should be `COLOR_PAIR_*` on lines 17, 18, 21, 25. These cause NameError at import time.
- **Fix snake.py list multiplication bug**: `[(0, 0)] * length` creates shared references. Must use list comprehension: `[position for _ in range(length)]`.
- **Fix food.py off-by-one error**: `random.randint(1, height - 2)` excludes valid board positions. Should be `random.randint(0, height - 1)`.
- **Fix game.py typo**: `get_opposite_direction` function does not exist in utils.py. Should be `get_opposite_direction` and the function needs to be implemented.
- **Fix snake.py direction type mismatch**: `direction` is a string but used as list index in utils.py. Should use consistent types.

### Medium Priority
- **Add exception handling for curses operations**: Missing try/except around curses calls in game.py and __main__.py. Non-curses environments will crash with cryptic errors.
- **Add input validation for snake positions**: Snake could be placed outside board. Should validate in Snake.move() and Snake.extend().
- **Add game state validation**: Check for snake/board collision before rendering. Prevent rendering errors.
- **Use absolute imports**: Relative imports like `from .game` may fail in some Python execution contexts. Should use `from snake_game.game`.

### Low Priority
- **Remove dead code in utils.py**: `get_keypress()` is defined but never used. Should be removed to reduce confusion.
- **Fix docstring typo in utils.py**: `get_opposite` should be `get_opposite`. Minor documentation fix.
- **Add type hints**: No type hints used in any file. Adding them would improve IDE support and catch errors.
- **Add docstrings to Snake methods**: Some methods lack docstrings. Adding them would improve maintainability.
- **Consider using enums for directions**: Using strings like 'UP' is error-prone. Could use Enum or constants from config.py.

## Dependency Graph

```
snake_game/
├── __init__.py (package metadata)
│
├── __main__.py
│   └── game.py -> Game class
│
├── board.py
│   ├── config.py -> BOARD_WIDTH, BOARD_HEIGHT
│   ├── snake.py -> Snake class
│   └── food.py -> Food class
│
├── config.py (constants only)
│
├── food.py
│   └── config.py -> BOARD_WIDTH, BOARD_HEIGHT
│
├── game.py
│   ├── config.py -> BOARD_WIDTH, BOARD_HEIGHT, INITIAL_SPEED, UP, DOWN, LEFT, RIGHT
│   ├── snake.py -> Snake class
│   ├── food.py -> Food class
│   ├── board.py -> Board class
│   └── utils.py -> get_opposite_direction() [BROKEN]
│
├── main.py
│   └── game.py -> Game class
│
├── snake.py
│   └── config.py -> UP, DOWN, LEFT, RIGHT
│
└── utils.py
    └── config.py -> UP, DOWN, LEFT, RIGHT
```

Full import chain:
```
__main__.py
  -> game.py
    -> config.py
    -> snake.py
      -> config.py
    -> food.py
      -> config.py
    -> board.py
      -> config.py
      -> snake.py
      -> food.py
    -> utils.py
      -> config.py
  -> board.py
    -> config.py
    -> snake.py
    -> food.py
```

Circular dependency risk: None detected. All imports are acyclic.

Module count: 8 (config.py, food.py, snake.py, utils.py, board.py, game.py, main.py, __main__.py, __init__.py)
