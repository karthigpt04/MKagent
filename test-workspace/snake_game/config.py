"""Configuration constants for the Snake game."""

# Board dimensions
BOARD_WIDTH = 40
BOARD_HEIGHT = 20

# Game settings
INITIAL_SNAKE_LENGTH = 3
INITIAL_SPEED = 10  # ticks per second

# Direction vectors as (dy, dx) tuples
UP = (-1, 0)
DOWN = (1, 0)
LEFT = (0, -1)
RIGHT = (0, 1)

# Color pair IDs for curses (standard curses color pairs)
COLOR_BORDER = 1
COLOR_SNAKE = 2
COLOR_FOOD = 3
COLOR_TEXT = 4
COLOR_SCORE = 5
