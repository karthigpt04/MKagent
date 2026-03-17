"""Utility functions for the Snake game."""

from typing import Tuple


def format_score(score: int) -> str:
    """Format the score for display."""
    return f"Score: {score}"


def get_opposite_direction(direction: Tuple[int, int]) -> Tuple[int, int]:
    """Return the opposite direction tuple."""
    dy, dx = direction
    return (-dy, -dx)
