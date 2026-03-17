from .models import Task
from .storage import JSONStorage
from .exceptions import TaskNotFoundError, InvalidStateTransitionError, DependencyError
from .projects import ProjectManager
from .users import UserManager
from typing import List, Optional


class TaskManager:
    def __init__(self, storage: JSONStorage, project_manager: ProjectManager, user_manager: UserManager):
        self.storage = storage
        self.project_manager = project_manager
        self.user_manager = user_manager

    def create(self, project_id: str, title: str, description: str, assignee_id: str, priority: int = 3, estimated_hours: float = 0, due_date: Optional[str] = None, dependencies: Optional[List[str]] = None) -> Task:
        # Validate project and user exist
        self.project_manager.get(project_id)
        self.user_manager.get(assignee_id)
        
        # Generate task ID
        tasks = self.storage.load("tasks", Task)
        task_id = f"TASK-{len(tasks) + 1:03d}"
        
        # Create task
        task = Task(
            task_id=task_id,
            project_id=project_id,
            title=title,
            description=description,
            assignee_id=assignee_id,
            status="todo",
            priority=priority,
            estimated_hours=estimated_hours,
            actual_hours=0,
            created_at=datetime.now().isoformat(),
            due_date=due_date,
            dependencies=dependencies or []
        )
        
        # Save task
        tasks.append(task)
        self.storage.save("tasks", tasks)
        return task

    def get(self, task_id: str) -> Task:
        tasks = self.storage.load("tasks", Task)
        for task in tasks:
            if task.task_id == task_id:
                return task
        raise TaskNotFoundError(f"Task with ID {task_id} not found")

    def update_status(self, task_id: str, new_status: str) -> Task:
        # Define valid transitions
        valid_transitions = {
            "todo": ["in_progress"],
            "in_progress": ["review", "blocked"],
            "review": ["done", "in_progress"],
            "blocked": ["in_progress"],
            "done": []  # Terminal state
        }
        
        task = self.get(task_id)
        current_status = task.status
        
        if new_status not in valid_transitions[current_status]:
            raise InvalidStateTransitionError(f"Cannot transition from {current_status} to {new_status}")
        
        # Update status
        task.status = new_status
        
        # Save updated task
        tasks = self.storage.load("tasks", Task)
        for i, t in enumerate(tasks):
            if t.task_id == task_id:
                tasks[i] = task
                break
        
        self.storage.save("tasks", tasks)
        return task

    def list_by_project(self, project_id: str, status: Optional[str] = None) -> List[Task]:
        tasks = self.storage.load("tasks", Task)
        filtered_tasks = [task for task in tasks if task.project_id == project_id]
        
        if status:
            filtered_tasks = [task for task in filtered_tasks if task.status == status]
        
        return filtered_tasks

    def check_dependencies(self, task_id: str) -> bool:
        task = self.get(task_id)
        
        # Check if all dependencies are completed
        tasks = self.storage.load("tasks", Task)
        for dep_id in task.dependencies:
            for t in tasks:
                if t.task_id == dep_id and t.status != "done":
                    return False
        
        return True
