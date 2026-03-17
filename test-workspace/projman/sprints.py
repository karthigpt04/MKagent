from .models import Sprint, Task
from .storage import JSONStorage
from .exceptions import ProjectNotFoundError, TaskNotFoundError
from .projects import ProjectManager
from .tasks import TaskManager
from typing import List, Optional


class SprintManager:
    def __init__(self, storage: JSONStorage, project_manager: ProjectManager, task_manager: TaskManager):
        self.storage = storage
        self.project_manager = project_manager
        self.task_manager = task_manager

    def create(self, project_id: str, name: str, start_date, end_date, goal: str) -> Sprint:
        # Validate project exists
        self.project_manager.get(project_id)
        
        # Generate sprint ID
        sprint_id = f"SPR-{len(self.storage.load('sprints', Sprint)) + 1:03d}"
        
        sprint = Sprint(
            sprint_id=sprint_id,
            project_id=project_id,
            name=name,
            start_date=start_date,
            end_date=end_date,
            goal=goal,
            status="planning"
        )
        
        # Save sprint
        sprints = self.storage.load("sprints", Sprint)
        sprints.append(sprint)
        self.storage.save("sprints", sprints)
        
        return sprint

    def add_task(self, sprint_id: str, task_id: str) -> None:
        # Validate sprint and task exist
        sprint = self.get(sprint_id)
        self.task_manager.get(task_id)
        
        # Store in sprint_tasks collection
        sprint_tasks = self.storage.load("sprint_tasks", dict)
        if sprint_id not in sprint_tasks:
            sprint_tasks[sprint_id] = []
        
        if task_id not in sprint_tasks[sprint_id]:
            sprint_tasks[sprint_id].append(task_id)
            
        self.storage.save("sprint_tasks", sprint_tasks)

    def get_tasks(self, sprint_id: str) -> List[Task]:
        sprint = self.get(sprint_id)
        sprint_tasks = self.storage.load("sprint_tasks", dict)
        
        if sprint_id not in sprint_tasks:
            return []
        
        task_ids = sprint_tasks[sprint_id]
        tasks = self.storage.load("tasks", Task)
        return [task for task in tasks if task.task_id in task_ids]

    def get(self, sprint_id: str) -> Sprint:
        sprints = self.storage.load("sprints", Sprint)
        for sprint in sprints:
            if sprint.sprint_id == sprint_id:
                return sprint
        raise ProjectNotFoundError(f"Sprint {sprint_id} not found")

    def get_burndown(self, sprint_id: str) -> dict:
        sprint = self.get(sprint_id)
        tasks = self.get_tasks(sprint_id)
        
        total_estimated = sum(task.estimated_hours for task in tasks)
        completed_hours = sum(task.actual_hours for task in tasks if task.status == "done")
        remaining_hours = total_estimated - completed_hours
        
        return {
            "total_estimated": total_estimated,
            "completed_hours": completed_hours,
            "remaining_hours": remaining_hours
        }

    def list_all(self, project_id: str) -> List[Sprint]:
        sprints = self.storage.load("sprints", Sprint)
        return [sprint for sprint in sprints if sprint.project_id == project_id]