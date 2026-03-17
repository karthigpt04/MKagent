# Task: Build a Theatre Seat Allocator

Create a Python package called `theatre/` with a seat allocation system for a 6x6 theatre (6 rows, 6 columns).

## Seat Allocation Logic

When a person requests a seat (e.g. row 2, col 3):
1. **Check requested seat** — if it's free, allocate it. Done.
2. **Check same row** — if the requested seat is taken, scan left and right in the same row for the nearest free seat. Allocate the nearest one.
3. **Check same column** — if no free seat in that row, scan up and down in the same column for the nearest free seat. Allocate the nearest one.
4. **Check diagonals** — if no free seat in that column either, scan all 4 diagonals outward from the requested seat for the nearest free seat. Allocate the nearest one.
5. **Theatre full** — if no seat found anywhere, return None.

"Nearest" means the seat with the smallest distance (number of steps) from the requested position.

## Project Structure

```
theatre/
  __init__.py        # Package init
  config.py          # Constants: ROWS=6, COLS=6
  seat_map.py        # SeatMap class: 6x6 grid, tracks allocated/free seats
  allocator.py       # Allocator class: implements the row→column→diagonal fallback logic
  display.py         # display_map(seat_map) function: prints the 6x6 grid to terminal (X=taken, O=free)
  __main__.py        # Interactive CLI: ask user for row,col input, show allocation result, display map
```

## Required Classes and Methods

### SeatMap (seat_map.py)
- `__init__(rows=6, cols=6)` — create empty grid
- `is_free(row, col) -> bool`
- `allocate(row, col) -> bool` — mark seat as taken, return True if was free
- `free_seats() -> list[tuple]` — list of all free (row, col) pairs
- `is_full() -> bool`
- `get_grid() -> list[list[bool]]` — 2D grid (True=taken, False=free)

### Allocator (allocator.py)
- `__init__(seat_map: SeatMap)`
- `allocate(row, col) -> tuple | None` — try to allocate using the row→column→diagonal fallback. Returns the (row, col) actually allocated, or None if theatre is full.
- `_find_in_row(row, col) -> tuple | None`
- `_find_in_col(row, col) -> tuple | None`
- `_find_in_diagonals(row, col) -> tuple | None`

### display_map (display.py)
- `display_map(seat_map) -> str` — returns a string showing the 6x6 grid with row/col headers. Use `[X]` for taken, `[ ]` for free.

## Step 1: Create all files with correct relative imports

Use `from .config import ROWS, COLS` style imports. NOT `from config import ...`.

## Step 2: Run verification commands

```bash
python3 -c "from theatre.config import ROWS, COLS; print('config OK', ROWS, COLS)"
python3 -c "from theatre.seat_map import SeatMap; m = SeatMap(); print('seat_map OK, free:', len(m.free_seats()))"
python3 -c "from theatre.allocator import Allocator; from theatre.seat_map import SeatMap; a = Allocator(SeatMap()); print('allocator OK')"
python3 -c "from theatre.display import display_map; from theatre.seat_map import SeatMap; print(display_map(SeatMap())); print('display OK')"
```

## Step 3: Write and run _smoke_test.py

Create `_smoke_test.py` in the workspace root that tests:
1. SeatMap: allocate a seat, check is_free returns False, free_seats count decreases
2. Allocator — row fallback: fill seat (2,3), request (2,3) again → should get nearby seat in row 2
3. Allocator — column fallback: fill all of row 2, request (2,3) → should get seat in column 3
4. Allocator — diagonal fallback: fill row 2 and column 3 entirely, request (2,3) → should get a diagonal seat
5. display_map: output contains [X] and [ ]
6. Print "SMOKE OK" at the end

Run: `python3 _smoke_test.py`

## Done Criteria

- All verification commands pass
- _smoke_test.py prints "SMOKE OK"
- All 6 files created with correct imports
- Allocation fallback logic works: row → column → diagonal
