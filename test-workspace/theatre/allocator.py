# Allocator module for the theatre seat allocator

from .config import ROWS, COLS
from .seat_map import SeatMap


class Allocator:
    def __init__(self, seat_map: SeatMap):
        self.seat_map = seat_map

    def allocate(self, row: int, col: int):
        """Allocate a seat using row->column->diagonal fallback logic.
        Returns the allocated (row, col) tuple or None if full.
        """
        # Step 1: Check requested seat
        if self.seat_map.is_free(row, col):
            self.seat_map.allocate(row, col)
            return (row, col)
        # Step 2: Same row fallback
        result = self._find_in_row(row, col)
        if result:
            self.seat_map.allocate(*result)
            return result
        # Step 3: Same column fallback
        result = self._find_in_col(row, col)
        if result:
            self.seat_map.allocate(*result)
            return result
        # Step 4: Diagonal fallback
        result = self._find_in_diagonals(row, col)
        if result:
            self.seat_map.allocate(*result)
            return result
        # Step 5: Theatre full
        return None

    def _find_in_row(self, row, col):
        # Scan left and right for nearest free seat in the same row
        for offset in range(1, COLS):
            left = col - offset
            right = col + offset
            if left >= 0 and self.seat_map.is_free(row, left):
                return (row, left)
            if right < COLS and self.seat_map.is_free(row, right):
                return (row, right)
        return None

    def _find_in_col(self, row, col):
        # Scan up and down for nearest free seat in the same column
        for offset in range(1, ROWS):
            up = row - offset
            down = row + offset
            if up >= 0 and self.seat_map.is_free(up, col):
                return (up, col)
            if down < ROWS and self.seat_map.is_free(down, col):
                return (down, col)
        return None

    def _find_in_diagonals(self, row, col):
        # Scan all four diagonals outward for nearest free seat
        for offset in range(1, max(ROWS, COLS)):
            candidates = [
                (row - offset, col - offset),  # up-left
                (row - offset, col + offset),  # up-right
                (row + offset, col - offset),  # down-left
                (row + offset, col + offset)   # down-right
            ]
            for r, c in candidates:
                if 0 <= r < ROWS and 0 <= c < COLS and self.seat_map.is_free(r, c):
                    return (r, c)
        return None
