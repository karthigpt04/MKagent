from .models import TimeEntry
from .storage import JSONStorage
from .exceptions import TaskNotFoundError, UserNotFoundError
from .tasks import TaskManager
from typing import List, Optional


class TimeTracker:
    def __init__(self, storage: JSONStorage, task_manager: TaskManager):
        self.storage = storage
        self.task_manager = task_manager

    def log_time(self, task_id: str, user_id: str, hours: float, description: str, date: Optional[str] = None) -> str:
        # Generate unique entry ID
        entries = self.storage.load("time_entries", TimeEntry)
        entry_id = f"TE-{len(entries) + 1:03d}"
        
        # Create new time entry
        entry = TimeEntry(
            entry_id=entry_id,
            task_id=task_id,
            user_id=user_id,
            hours=hours,
            description=description,
            date=date or datetime.now().strftime("%Y-%m-%d")
        )
        
        # Validate task and user exist
        self.task_manager.get(task_id)
        # TODO: Validate user exists
        
        # Save entry
        entries.append(entry)
        self.storage.save("time_entries", entries)
        return entry_id

    def get_task_time(self, task_id: str) -> float:
        entries = self.storage.load("time_entries", TimeEntry)
        return sum(entry.hours for entry in entries if entry.task_id == task_id)

    def get_user_time(self, user_id: str) -> float:
        entries = self.storage.load("time_entries", TimeEntry)
        return sum(entry.hours for entry in entries if entry.user_id == user_id)