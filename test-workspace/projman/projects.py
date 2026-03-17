from .models import Project
from .storage import JSONStorage
from .exceptions import ProjectNotFoundError, UserNotFoundError
from typing import List, Optional


class ProjectManager:
    def __init__(self, storage: JSONStorage, user_manager):
        self.storage = storage
        self.user_manager = user_manager

    def create(self, name: str, description: str, owner_id: str, tags: Optional[List[str]] = None) -> Project:
        # Validate owner exists
        try:
            self.user_manager.get(owner_id)
        except UserNotFoundError:
            raise UserNotFoundError(f"User with ID {owner_id} not found")

        # Generate project ID
        projects = self.list_all()
        project_id = f"PRJ-{len(projects) + 1:03d}"

        # Create project
        project = Project(
            project_id=project_id,
            name=name,
            description=description,
            owner_id=owner_id,
            status="active",
            created_at=datetime.now(),
            tags=tags or []
        )

        # Save project
        projects = self.storage.load("projects", Project)
        projects.append(project)
        self.storage.save("projects", projects)

        return project

    def get(self, project_id: str) -> Project:
        projects = self.storage.load("projects", Project)
        for project in projects:
            if project.project_id == project_id:
                return project
        raise ProjectNotFoundError(f"Project with ID {project_id} not found")

    def list_all(self, status: Optional[str] = None) -> List[Project]:
        projects = self.storage.load("projects", Project)
        if status:
            return [p for p in projects if p.status == status]
        return projects

    def get_stats(self, project_id: str) -> dict:
        project = self.get(project_id)
        tasks = self.storage.load("tasks", Task)
        task_stats = {
            "todo": 0,
            "in_progress": 0,
            "review": 0,
            "done": 0,
            "blocked": 0
        }

        for task in tasks:
            if task.project_id == project_id:
                task_stats[task.status] += 1

        total_tasks = sum(task_stats.values())
        completion_pct = (task_stats["done"] / total_tasks * 100) if total_tasks > 0 else 0

        return {
            "tasks_by_status": task_stats,
            "total_tasks": total_tasks,
            "completion_pct": completion_pct
        }

    def archive(self, project_id: str):
        project = self.get(project_id)
        project.status = "archived"
        projects = self.storage.load("projects", Project)
        for i, p in enumerate(projects):
            if p.project_id == project_id:
                projects[i] = project
                break
        self.storage.save("projects", projects)