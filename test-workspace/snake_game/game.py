"""Game class for the Snake game - core game loop, tick logic, and score tracking."""

import curses
from typing import Optional

from .config import BOARD_WIDTH, BOARD_HEIGHT, INITIAL_SPEED
from .snake import Snake
from .food import Food
from .board import Board
from .utils import opposite_direction


class Game:
    """Main game controller that manages the game loop and state."""

    def __init__(self, window: curses.window):
        """Initialize the game with a curses window."""
        self.window = window
        self.board = Board(window, BOARD_WIDTH, BOARD_HEIGHT)
        self.snake = Snake(BOARD_HEIGHT // 2, BOARD_WIDTH // 2, 3)
        self.food = Food(BOARD_WIDTH, BOARD_HEIGHT)
        self.food.spawn(self.snake.body)
        
        self.score = 0
        self.direction = (-1, 0)  # Start moving up
        self.next_direction: Optional[tuple] = None
        self.running = False
        self.game_over_flag = False

    def run(self):
        """Main game loop that handles input, updates, and rendering."""
        self.running = True
        self.game_over_flag = False
        
        # Hide cursor and setup input
        curses.curs_set(0)
        self.window.nodelay(True)
        
        # Main game loop
        while self.running:
            # Handle input (non-blocking)
            try:
                key = self.window.getch()
                if key != -1:
                    self.handle_input(key)
            except:
                pass
            
            # Update direction from queued input
            if self.next_direction is not None:
                self.direction = self.next_direction
                self.next_direction = None
            
            # Tick the game state
            self.tick()
            
            # Draw the game state
            self.draw()
            
            # Control game speed
            curses.napfd()  # napfd() is not available, use napfd() replacement
            # Use time.sleep for speed control instead
            import time
            time.sleep(1.0 / INITIAL_SPEED)
            
            # Check for game over
            if self.game_over_flag:
                self.game_over()
                break

    def handle_input(self, key):
        """Map arrow keys to direction changes, preventing 180-degree reversals."""
        # Arrow keys (curses returns these values)
        if key == curses.KEY_UP:
            new_dir = (-1, 0)
        elif key == curses.KEY_DOWN:
            new_dir = (1, 0)
        elif key == curses.KEY_LEFT:
            new_dir = (0, -1)
        elif key == curses.KEY_RIGHT:
            new_dir = (0, 1)
        elif key in (ord('q'), ord('Q')):
            self.running = False
            return
        else:
            return  # Ignore other keys
        
        # Prevent 180-degree reversal (can't go directly opposite to current direction)
        if new_dir == opposite_direction(self.direction):
            return
        
        # Queue the direction change for next tick
        self.next_direction = new_dir

    def tick(self):
        """Update game state: move snake, check collisions."""
        # Move the snake
        old_tail = self.snake.move(self.direction)
        
        # Check for food collision
        if self.snake.head == self.food.position:
            self.snake.grow()
            self.score += 1
            self.food.spawn(self.snake.body)
        
        # Check for wall collision
        if self.board.is_wall(*self.snake.head):
            self.game_over_flag = True
        
        # Check for self collision
        if self.snake.collides_with_self():
            self.game_over_flag = True

    def draw(self):
        """Render the current game state to the terminal."""
        # Clear the play area
        self.board.clear()
        
        # Draw the food
        self.board.draw_food(self.food)
        
        # Draw the snake
        self.board.draw_snake(self.snake)
        
        # Draw the score
        self.board.draw_score(self.score)
        
        # Refresh the display
        self.window.refresh()

    def game_over(self):
        """Show game over screen with final score and wait for keypress."""
        # Draw one more time to show final state
        self.board.clear()
        self.board.draw_snake(self.snake)
        self.board.draw_food(self.food)
        
        # Calculate center position for message
        mid_y = BOARD_HEIGHT // 2
        mid_x = BOARD_WIDTH // 2
        
        # Show game over message
        try:
            self.window.addstr(mid_y - 2, mid_x - 10, "GAME OVER", curses.A_REVERSE)
            self.window.addstr(mid_y, mid_x - 12, f"Final Score: {self.score}", curses.A_BOLD)
            self.window.addstr(mid_y + 2, mid_x - 14, "Press 'r' to restart or 'q' to quit", curses.A_DIM)
        except curses.error:
            pass  # Ignore rendering errors
        
        self.window.refresh()
        
        # Wait for user input
        self.window.nodelay(False)  # Blocking input
        key = self.window.getch()
        
        if key in (ord('r'), ord('R')):
            # Restart the game
            self.__init__(self.window)
            self.run()
        # Otherwise, exit (r or q was pressed in handle_input)
