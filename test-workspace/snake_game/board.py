"""Board rendering for the Snake game."""

import curses

from .config import BOARD_WIDTH, BOARD_HEIGHT
from .snake import Snake
from .food import Food


class Board:
    """Board renderer for the Snake game."""

    # Curses color pair IDs
    COLOR_PAIR_BORDER = 1
    COLOR_PAIR_SNAKE = 2
    COLOR_PAIR_FOOD = 3
    COLOR_PAIR_SCORE = 4

    def __init__(self, stdscr):
        """Initialize the board renderer."""
        self.stdscr = stdscr
        self._setup_colors()

    def _setup_colors(self):
        """Setup curses color pairs."""
        # Check if terminal supports colors
        if curses.has_colors():
            curses.start_color()
            curses.init_pair(self.COLOR_PAIR_BORDER, curses.COLOR_WHITE, curses.COLOR_BLACK)
            curses.init_pair(self.COLOR_PAIR_SNAKE, curses.COLOR_GREEN, curses.COLOR_BLACK)
            curses.init_pair(self.COLOR_PAIR_FOOD, curses.COLOR_RED, curses.COLOR_BLACK)
            curses.init_pair(self.COLOR_PAIR_SCORE, curses.COLOR_CYAN, curses.COLOR_BLACK)

    def draw(self, snake: Snake, food: Food, score: int):
        """Draw the game board, snake, food, and score."""
        self.stdscr.erase()

        # Draw border
        self._draw_border()

        # Draw food
        self._draw_food(food)

        # Draw snake
        self._draw_snake(snake)

        # Draw score
        self._draw_score(score)

        # Refresh the display
        self.stdscr.refresh()

    def _draw_border(self):
        """Draw the game board border."""
        color = self.COLOR_PAIR_BORDER if curses.has_colors() else 0

        # Top-left corner
        self.stdscr.addch(0, 0, '+', color)
        # Top horizontal line
        self.stdscr.addstr(0, 1, '-' * (BOARD_WIDTH - 2), color)
        # Top-right corner
        self.stdscr.addch(0, BOARD_WIDTH - 1, '+', color)

        # Left and right vertical lines
        for y in range(1, BOARD_HEIGHT - 1):
            self.stdscr.addch(y, 0, '|', color)
            self.stdscr.addch(y, BOARD_WIDTH - 1, '|', color)

        # Bottom-left corner
        self.stdscr.addch(BOARD_HEIGHT - 1, 0, '+', color)
        # Bottom horizontal line
        self.stdscr.addstr(BOARD_HEIGHT - 1, 1, '-' * (BOARD_WIDTH - 2), color)
        # Bottom-right corner
        self.stdscr.addch(BOARD_HEIGHT - 1, BOARD_WIDTH - 1, '+', color)

    def _draw_snake(self, snake: Snake):
        """Draw the snake on the board."""
        color = self.COLOR_PAIR_SNAKE if curses.has_colors() else 0

        for i, (y, x) in enumerate(snake.body):
            # Head is '@', other segments are 'o'
            char = '@' if i == 0 else 'o'
            self.stdscr.addch(y, x, char, color)

    def _draw_food(self, food: Food):
        """Draw the food on the board."""
        if food.position is None:
            return

        color = self.COLOR_PAIR_FOOD if curses.has_colors() else 0
        y, x = food.position
        self.stdscr.addch(y, x, '*', color)

    def _draw_score(self, score: int):
        """Draw the score on the board."""
        color = self.COLOR_PAIR_SCORE if curses.has_colors() else 0

        score_str = f"Score: {score}"
        # Draw score at top-right corner
        self.stdscr.addstr(0, BOARD_WIDTH - 10, score_str, color)
