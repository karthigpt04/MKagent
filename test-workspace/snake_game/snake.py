"""Snake game snake entity."""

from .config import UP, DOWN, LEFT, RIGHT


class Snake:
    """Snake game snake entity."""

    def __init__(self, start_x: int = 10, start_y: int = 10):
        """Initialize snake with starting position."""
        self.body = [(start_y, start_x)]
        self.direction = RIGHT
        self._growing = False

    def grow(self) -> None:
        """Enable growth mode for next move."""
        self._growing = True

    def move(self) -> None:
        """Advance snake by one step in current direction."""
        # Calculate new head position
        dy, dx = self.direction
        head_y, head_x = self.body[0]
        new_head = (head_y + dy, head_x + dx)

        # Add new head
        self.body.insert(0, new_head)

        # Remove tail unless growing
        if not self._growing:
            self.body.pop()
        else:
            self._growing = False

    def collides_with_self(self) -> bool:
        """Check if snake head overlaps with its own body (excluding head)."""
        head = self.body[0]
        # Check if head appears more than once in body
        return self.body.count(head) > 1

    def collides_with_wall(self, height: int, width: int) -> bool:
        """Check if snake head is on or outside the border."""
        y, x = self.body[0]
        return not (1 <= y < height - 1 and 1 <= x < width - 1)
