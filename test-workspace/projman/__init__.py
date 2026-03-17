__version__ = '0.1.0'

# Project Management System
# This package provides a CLI-based project management solution

# Expose core functionality at package level
from .models import User, Project, Task, Sprint, TimeEntry
from .users import UserManager
from .projects import ProjectManager
from .tasks import TaskManager
from .sprints import SprintManager
from .time_tracking import TimeTracker
from .reports import ReportGenerator
from .middleware import EventBus, AuditMiddleware

__all__ = [
    'User', 'Project', 'Task', 'Sprint', 'TimeEntry',
    'UserManager', 'ProjectManager', 'TaskManager', 'SprintManager',
    'TimeTracker', 'ReportGenerator', 'EventBus', 'AuditMiddleware'
]