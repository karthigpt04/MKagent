"""Food entity for the Snake game."""

import random

from .config import BOARD_HEIGHT, BOARD_WIDTH


class Food:
    """Food entity that the snake can eat."""

    def __init__(self):
        """Initialize food at a random position."""
        self._position = (0, 0)
        self.respawn([])

    @property
    def position(self) -> tuple:
        """Get the current position of the food."""
        return self._position

    def respawn(self, snake_body: list, height: int = None, width: int = None):
        """Place food at a random position not on the snake."""
        if height is None:
            height = BOARD_HEIGHT
        if width is None:
            width = BOARD_WIDTH

        snake_positions = set(snake_body)

        while True:
            y = random.randint(1, height - 2)
            x = random.randint(1, width - 2)
            if (y, x) not in snake_positions:
                self._position = (y, x)
                break
