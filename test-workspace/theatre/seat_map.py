"""
SeatMap module for the theatre seat allocator.
"""

from .config import ROWS, COLS


class SeatMap:
    def __init__(self, rows=ROWS, cols=COLS):
        self.rows = rows
        self.cols = cols
        # Initialize a 2D grid of False (free) seats
        self.grid = [[False for _ in range(cols)] for _ in range(rows)]

    def is_free(self, row, col):
        return not self.grid[row][col]

    def allocate(self, row, col):
        if self.is_free(row, col):
            self.grid[row][col] = True
            return True
        return False

    def free_seats(self):
        return [(r, c) for r in range(self.rows) for c in range(self.cols) if not self.grid[r][c]]

    def is_full(self):
        return all(self.grid[r][c] for r in range(self.rows) for c in range(self.cols))

    def get_grid(self):
        return self.grid
