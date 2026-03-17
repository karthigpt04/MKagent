
# Display module for the theatre seat allocator

from .seat_map import SeatMap


def display_map(seat_map: SeatMap) -> str:
    """Return a string representation of the seat map.
    X = taken, O = free, with row/col headers.
    """
    grid = seat_map.get_grid()
    rows, cols = seat_map.rows, seat_map.cols
    # Header
    header = "   " + " ".join(f"{c+1:2}" for c in range(cols)) + "\n"
    lines = [header]
    for r in range(rows):
        line = f"{r+1:2} "
        for c in range(cols):
            line += "[X]" if grid[r][c] else "[ ]"
        lines.append(line)
    return "\n".join(lines)
