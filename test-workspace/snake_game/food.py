"""Food class for the Snake game."""

import random
from typing import List, Tuple


class Food:
    """Represents food that can be eaten by the snake."""

    def __init__(self, board_width: int, board_height: int):
        """
        Initialize food with board boundaries.
        The play area is inside the border, so valid positions are (1..height-2, 1..width-2).
        """
        self._board_width = board_width
        self._board_height = board_height
        self._position = (0, 0)

    @property
    def position(self) -> Tuple[int, int]:
        """Return the current food position."""
        return self._position

    def spawn(self, snake_body: List[Tuple[int, int]]) -> None:
        """
        Spawn food at a random position not occupied by the snake.
        The play area is inside the border, so valid y range is 1..height-2, x range is 1..width-2.
        """
        # Calculate valid range inside the border
        min_y, max_y = 1, self._board_height - 2
        min_x, max_x = 1, self._board_width - 2

        # Keep trying until we find a position not on the snake
        while True:
            y = random.randint(min_y, max_y)
            x = random.randint(min_x, max_x)
            if (y, x) not in snake_body:
                self._position = (y, x)
                break
