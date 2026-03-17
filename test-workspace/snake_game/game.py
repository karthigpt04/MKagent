"""Main game logic for the Snake game."""

import curses

from .config import BOARD_WIDTH, BOARD_HEIGHT, INITIAL_SPEED, UP, DOWN, LEFT, RIGHT
from .snake import Snake
from .food import Food
from .board import Board
from .utils import get_opposite_direction


class Game:
    """Main game logic for the Snake game."""

    def __init__(self):
        """Initialize the game state."""
        self.snake = Snake()
        self.food = Food()
        self.food.respawn(self.snake.body, BOARD_HEIGHT, BOARD_WIDTH)
        self.score = 0
        self._game_over = False

    def handle_input(self, key: int) -> None:
        """Handle keyboard input and update snake direction."""
        if key == curses.KEY_UP and self.snake.direction != DOWN:
            self.snake.direction = UP
        elif key == curses.KEY_DOWN and self.snake.direction != UP:
            self.snake.direction = DOWN
        elif key == curses.KEY_LEFT and self.snake.direction != RIGHT:
            self.snake.direction = LEFT
        elif key == curses.KEY_RIGHT and self.snake.direction != LEFT:
            self.snake.direction = RIGHT

    def update(self) -> None:
        """Update the game state by one step."""
        if self._game_over:
            return

        # Move the snake
        self.snake.move()

        # Check for food collision
        if self.snake.body[0] == self.food.position:
            self.snake.grow()
            self.score += 1
            self.food.respawn(self.snake.body, BOARD_HEIGHT, BOARD_WIDTH)

        # Check for game over conditions
        if self.is_game_over():
            self._game_over = True

    def is_game_over(self) -> bool:
        """Check if the game is over."""
        return self.snake.collides_with_self() or self.snake.collides_with_wall(BOARD_HEIGHT, BOARD_WIDTH)

    def run(self, stdscr) -> None:
        """Run the main game loop using curses."""
        # Setup
        curses.curs_set(0)
        stdscr.nodelay(True)
        stdscr.timeout(INITIAL_SPEED)

        # Initialize colors
        curses.start_color()
        curses.init_pair(1, curses.COLOR_WHITE, curses.COLOR_BLACK)   # Border
        curses.init_pair(2, curses.COLOR_GREEN, curses.COLOR_BLACK)  # Snake
        curses.init_pair(3, curses.COLOR_RED, curses.COLOR_BLACK)    # Food
        curses.init_pair(4, curses.COLOR_CYAN, curses.COLOR_BLACK)   # Score

        # Create board renderer
        board = Board(stdscr)

        # Main game loop
        while True:
            # Handle input
            try:
                key = stdscr.getch()
            except:
                key = -1

            if key == ord('q'):
                return

            self.handle_input(key)

            # Update game state
            self.update()

            # Draw
            board.draw(self.snake, self.food, self.score)

            # Check for game over
            if self._game_over:
                break

        # Show game over message
        stdscr.erase()
        msg = f"GAME OVER! Score: {self.score}"
        h, w = stdscr.getmaxyx()
        stdscr.addstr(h // 2, max(0, w // 2 - len(msg) // 2), msg)
        stdscr.addstr(h // 2 + 2, max(0, w // 2 - 10), "Press any key to exit")
        stdscr.refresh()
        stdscr.nodelay(False)
        stdscr.getch()
