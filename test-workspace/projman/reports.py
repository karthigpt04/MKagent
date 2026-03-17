from .models import User, Project, Task
from .users import UserManager
from .projects import ProjectManager
from .tasks import TaskManager
from typing import List, Dict, Any


class ReportGenerator:
    def __init__(self, user_manager: UserManager, project_manager: ProjectManager, task_manager: TaskManager):
        self.user_manager = user_manager
        self.project_manager = project_manager
        self.task_manager = task_manager

    def project_dashboard(self, project_id: str) -> Dict[str, Any]:
        project = self.project_manager.get(project_id)
        tasks = self.task_manager.list_by_project(project_id)
        
        # Count tasks by status
        tasks_by_status = {}
        for task in tasks:
            status = task.status
            if status not in tasks_by_status:
                tasks_by_status[status] = 0
            tasks_by_status[status] += 1
        
        total_tasks = len(tasks)
        completion_pct = 0
        if total_tasks > 0:
            done_tasks = tasks_by_status.get('done', 0)
            completion_pct = (done_tasks / total_tasks) * 100
        
        return {
            'project': project.to_dict(),
            'tasks_by_status': tasks_by_status,
            'total_tasks': total_tasks,
            'completion_pct': completion_pct
        }

    def team_workload(self, user_ids: List[str] = None) -> List[Dict[str, Any]]:
        users = self.user_manager.list_all()
        if user_ids:
            users = [u for u in users if u.user_id in user_ids]
        
        result = []
        for user in users:
            # Get tasks assigned to this user
            tasks = self.task_manager.list_by_assignee(user.user_id)
            task_count = len(tasks)
            result.append({
                'user_id': user.user_id,
                'username': user.username,
                'task_count': task_count
            })
        return result

    def format_table(self, headers: List[str], rows: List[List[str]]) -> str:
        # Calculate column widths
        col_widths = [len(header) for header in headers]
        for row in rows:
            for i, cell in enumerate(row):
                if i < len(col_widths):
                    col_widths[i] = max(col_widths[i], len(str(cell)))
        
        # Create separator line
        separator = '+'.join('-' * (width + 2) for width in col_widths)
        
        # Format header
        header_row = '| ' + ' | '.join(f'{header:^{col_widths[i]}}' for i, header in enumerate(headers)) + ' |'
        
        # Format data rows
        data_rows = []
        for row in rows:
            data_row = '| ' + ' | '.join(f'{str(cell):^{col_widths[i]}}' for i, cell in enumerate(row)) + ' |'
            data_rows.append(data_row)
        
        return f"\n{separator}\n{header_row}\n{separator}\n{'\n'.join(data_rows)}\n{separator}"