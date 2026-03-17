"""Entry point for the Snake game."""

import curses

from .config import BOARD_WIDTH, BOARD_HEIGHT, INITIAL_SPEED, UP, DOWN, LEFT, RIGHT
from .game import Game


def main(stdscr):
    """Main entry point for the Snake game."""
    # Hide cursor
    curses.curs_set(0)

    # game.run() handles color setup, input mode, and timeout

    # Create and run the game
    game = Game()
    game.run(stdscr)


if __name__ == "__main__":
    curses.wrapper(main)
