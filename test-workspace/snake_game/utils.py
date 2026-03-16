"""Utility functions for the Snake game."""

from typing import Tuple


def opposite_direction(d: Tuple[int, int]) -> Tuple[int, int]:
    """Return the opposite direction tuple."""
    dy, dx = d
    return (-dy, -dx)


def add_coords(a: Tuple[int, int], b: Tuple[int, int]) -> Tuple[int, int]:
    """Add two (y, x) coordinate tuples."""
    y1, x1 = a
    y2, x2 = b
    return (y1 + y2, x1 + x2)


def clamp(val: int, lo: int, hi: int) -> int:
    """Clamp a value to a range [lo, hi]."""
    return max(lo, min(val, hi))
