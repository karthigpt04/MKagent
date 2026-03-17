# Interactive CLI for the theatre seat allocator

from .config import ROWS, COLS
from .seat_map import SeatMap
from .allocator import Allocator
from .display import display_map


def main():
    seat_map = SeatMap()
    allocator = Allocator(seat_map)
    while True:
        try:
            user_input = input(f"Enter seat request as 'row,col' (0-{ROWS-1},0-{COLS-1}) or 'q' to quit: ")
            if user_input.lower() == 'q':
                break
            row_str, col_str = user_input.split(',')
            row, col = int(row_str.strip()), int(col_str.strip())
            allocated = allocator.allocate(row, col)
            if allocated:
                print(f"Allocated seat at ({allocated[0]}, {allocated[1]})")
            else:
                print("Theatre is full. No seats available.")
            print(display_map(seat_map))
        except Exception as e:
            print(f"Error: {e}")

if __name__ == "__main__":
    main()