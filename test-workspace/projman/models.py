from dataclasses import dataclass, field
from datetime import datetime
from typing import List, Optional


@dataclass
class User:
    user_id: str
    username: str
    email: str
    role: str  # "admin"/"manager"/"developer"
    created_at: datetime = field(default_factory=datetime.now)


@dataclass
class Project:
    project_id: str
    name: str
    description: str
    owner_id: str
    status: str  # "active"/"archived"
    created_at: datetime = field(default_factory=datetime.now)
    tags: List[str] = field(default_factory=list)


@dataclass
class Task:
    task_id: str
    project_id: str
    title: str
    description: str
    assignee_id: str
    status: str  # "todo"/"in_progress"/"review"/"done"/"blocked"
    priority: int  # 1-5
    estimated_hours: float = 0.0
    actual_hours: float = 0.0
    created_at: datetime = field(default_factory=datetime.now)
    due_date: Optional[datetime] = None
    dependencies: List[str] = field(default_factory=list)

    def to_dict(self):
        return {
            "task_id": self.task_id,
            "project_id": self.project_id,
            "title": self.title,
            "description": self.description,
            "assignee_id": self.assignee_id,
            "status": self.status,
            "priority": self.priority,
            "estimated_hours": self.estimated_hours,
            "actual_hours": self.actual_hours,
            "created_at": self.created_at.isoformat(),
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "dependencies": self.dependencies
        }

    @classmethod
    def from_dict(cls, data):
        data_copy = data.copy()
        data_copy["created_at"] = datetime.fromisoformat(data_copy["created_at"])
        if data_copy["due_date"]:
            data_copy["due_date"] = datetime.fromisoformat(data_copy["due_date"])
        return cls(**data_copy)


@dataclass
class Sprint:
    sprint_id: str
    project_id: str
    name: str
    start_date: datetime
    end_date: datetime
    goal: str
    status: str  # "planning"/"active"/"completed"


@dataclass
class TimeEntry:
    entry_id: str
    task_id: str
    user_id: str
    hours: float
    description: str
    date: datetime = field(default_factory=datetime.now)


# Methods for all dataclasses
def to_dict(self):
    return {field.name: getattr(self, field.name) for field in self.__dataclass_fields__.values()}

# Add to_dict method to each class
User.to_dict = to_dict
Project.to_dict = to_dict
Task.to_dict = to_dict
Sprint.to_dict = to_dict
TimeEntry.to_dict = to_dict

# Add from_dict classmethod to each class
@classmethod
def from_dict(cls, data):
    return cls(**data)

User.from_dict = from_dict
Project.from_dict = from_dict
Task.from_dict = from_dict
Sprint.from_dict = from_dict
TimeEntry.from_dict = from_dict
