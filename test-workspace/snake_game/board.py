"""Board class for rendering the game in the terminal."""

from typing import Tuple
import curses

from .config import BOARD_WIDTH, BOARD_HEIGHT


class Board:
    """Manages the game board rendering and border handling."""

    def __init__(self, window: curses.window, width: int, height: int):
        """Initialize the board with a curses window and dimensions."""
        self.window = window
        self.width = width
        self.height = height

    @property
    def top(self) -> int:
        """Top border Y coordinate."""
        return 1

    @property
    def bottom(self) -> int:
        """Bottom border Y coordinate."""
        return self.height

    @property
    def left(self) -> int:
        """Left border X coordinate."""
        return 1

    @property
    def right(self) -> int:
        """Right border X coordinate."""
        return self.width

    def draw_border(self) -> None:
        """Draw the border around the game area."""
        self.window.clear()
        # Top border
        self.window.addstr(self.top - 1, 0, "+" + "-" * self.width + "+")
        # Side borders
        for y in range(self.top, self.bottom + 1):
            self.window.addstr(y, 0, "|")
            self.window.addstr(y, self.right + 1, "|")
        # Bottom border
        self.window.addstr(self.bottom + 1, 0, "+" + "-" * self.width + "+")
        self.window.refresh()

    def draw_snake(self, snake) -> None:
        """Render the snake body on the board."""
        for y, x in snake.body:
            # Check if within playable area
            if self.left <= x <= self.right and self.top <= y <= self.bottom:
                self.window.addstr(y, x, "#")

    def draw_food(self, food) -> None:
        """Render the food on the board."""
        if food.position:
            y, x = food.position
            if self.left <= x <= self.right and self.top <= y <= self.bottom:
                self.window.addstr(y, x, "*")

    def draw_score(self, score: int) -> None:
        """Draw the current score at the top of the board."""
        score_str = f" Score: {score} "
        self.window.addstr(0, 1, score_str)

    def clear(self) -> None:
        """Clear the play area inside the border."""
        for y in range(self.top, self.bottom + 1):
            for x in range(self.left, self.right + 1):
                self.window.addstr(y, x, " ")

    def is_wall(self, y: int, x: int) -> bool:
        """Check if a coordinate is on or outside the border."""
        return (x < self.left or x > self.right or y < self.top or y > self.bottom)
