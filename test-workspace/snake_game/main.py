"""Entry point for the Snake game - initializes curses and starts the game loop."""

import curses

from .game import Game


def main(stdscr):
    """Main function that sets up curses and runs the game."""
    # Set up curses
    stdscr.nocok()
    stdscr.keypad(True)  # Enable arrow key support
    stdscr.clearout()
    stdscr.cbreak(True)  # Return control to terminal on interrupt
    stdscr.noecho()  # Don't echo user input

    # Initialize colors for curses
    curses.init_pair(1, curses.COLOR_WHITE, curses.COLOR_BLACK)
    curses.init_pair(2, curses.COLOR_GREEN, curses.COLOR_BLACK)
    curses.init_pair(3, curses.COLOR_RED, curses.COLOR_BLACK)
    curses.init_pair(4, curses.COLOR_CYAN, curses.COLOR_BLACK)

    # Create and run the game
    game = Game(stdscr)
    game.run()


if __name__ == "__main__":
    curses.wrapper(main)
