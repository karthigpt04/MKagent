"""Snake class for the Snake game."""

from typing import List, Tuple


class Snake:
    """Represents the snake in the game."""

    def __init__(self, start_y: int, start_x: int, length: int):
        """
        Initialize the snake with a starting position and length.
        Snake starts moving left from the starting position.
        """
        self._body: List[Tuple[int, int]] = []
        self._grow_next = False

        # Create snake body going left from start position
        for i in range(length):
            self._body.append((start_y, start_x - i))

    @property
    def head(self) -> Tuple[int, int]:
        """Return the head (front) of the snake."""
        return self._body[0]

    @property
    def body(self) -> List[Tuple[int, int]]:
        """Return the full body of the snake."""
        return self._body.copy()

    def move(self, direction: Tuple[int, int]) -> Tuple[int, int]:
        """
        Move the snake one step in the given direction.
        Returns the old tail position (for food collision detection).
        """
        dy, dx = direction
        old_tail = self._body[-1]

        # Calculate new head position
        new_head = (self._body[0][0] + dy, self._body[0][1] + dx)

        # Add new head
        self._body.insert(0, new_head)

        # Remove tail unless growing
        if not self._grow_next:
            self._body.pop()
        else:
            self._grow_next = False

        return old_tail

    def grow(self):
        """Flag that the next move should not remove the tail (snake grows)."""
        self._grow_next = True

    def collides_with_self(self) -> bool:
        """Return True if the head overlaps with any other body segment."""
        head = self.head
        # Check against all segments except the head itself
        return head in self._body[1:]
