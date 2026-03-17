"""Allow running the package with: python3 -m snake_game"""

import curses
from .game import Game


def main(stdscr):
    game = Game()
    game.run(stdscr)


curses.wrapper(main)
