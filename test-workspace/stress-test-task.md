# Task: Build a Project Management System (Long-Run Stress Test)

Build a Python CLI project management system with 15 files across multiple modules, a plugin system, and event middleware. This exercises all agent loop infrastructure: filesystem ops, planning, execution, verification, compaction, and memory.

## Project Structure

Create all files inside `projman/`:

```
projman/
  __init__.py
  __main__.py
  models.py
  exceptions.py
  storage.py
  users.py
  projects.py
  tasks.py
  time_tracking.py
  sprints.py
  reports.py
  middleware.py
  sample_data.py
  cli.py
  plugins/
    __init__.py
    priority_matrix.py
```

## File Specifications

### models.py (dataclasses)
- `User`: user_id, username, email, role ("admin"/"manager"/"developer"), created_at
- `Project`: project_id, name, description, owner_id, status ("active"/"archived"), created_at, tags (list)
- `Task`: task_id, project_id, title, description, assignee_id, status ("todo"/"in_progress"/"review"/"done"/"blocked"), priority (1-5), estimated_hours (float), actual_hours (float, default 0), created_at, due_date (optional), dependencies (list, default empty)
- `Sprint`: sprint_id, project_id, name, start_date, end_date, goal, status ("planning"/"active"/"completed")
- `TimeEntry`: entry_id, task_id, user_id, hours (float), description, date
- All have `to_dict()` and `@classmethod from_dict(cls, data)`. Put fields with defaults AFTER required fields.

### exceptions.py
- `ProjectNotFoundError`, `TaskNotFoundError`, `UserNotFoundError`, `DuplicateError`, `InvalidStateTransitionError`, `DependencyError`

### storage.py
- `JSONStorage(data_dir="data")`: create dir if missing
- `save(collection, records)` — save list to `{data_dir}/{collection}.json`
- `load(collection, model_class)` — load and deserialize via `from_dict`
- `backup(collection)` — timestamped copy in `{data_dir}/backups/`

### users.py
- `UserManager(storage)`:
  - `create(username, email, role="developer")` — auto-gen "USR-001" etc
  - `get(user_id)`, `list_all(role=None)`, `search(query)` — case-insensitive

### projects.py
- `ProjectManager(storage, user_manager)`:
  - `create(name, description, owner_id, tags=None)` — validate owner exists, auto-gen "PRJ-001"
  - `get(project_id)`, `list_all(status=None)`, `get_stats(project_id)` — task counts by status

### tasks.py
- `TaskManager(storage, project_manager, user_manager)`:
  - `create(project_id, title, description, assignee_id, priority=3, estimated_hours=0, due_date=None, dependencies=None)` — validate project/user exist
  - `get(task_id)`, `update_status(task_id, new_status)` — enforce transitions: todo→in_progress, in_progress→review/blocked, review→done/in_progress, blocked→in_progress, done is terminal
  - `list_by_project(project_id, status=None)`, `check_dependencies(task_id)` — True if all deps are "done"

### time_tracking.py
- `TimeTracker(storage, task_manager)`:
  - `log_time(task_id, user_id, hours, description, date=None)` — auto-gen "TE-001"
  - `get_task_time(task_id)` — sum of hours for task
  - `get_user_time(user_id)` — sum of hours for user

### sprints.py
- `SprintManager(storage, project_manager, task_manager)`:
  - `create(project_id, name, start_date, end_date, goal)` — auto-gen "SPR-001"
  - `add_task(sprint_id, task_id)` — store in "sprint_tasks" collection
  - `get_tasks(sprint_id)` — return tasks in sprint
  - `get_burndown(sprint_id)` — dict with total_estimated, completed_hours, remaining_hours

### reports.py
- `ReportGenerator(user_manager, project_manager, task_manager)`:
  - `project_dashboard(project_id)` — dict with tasks_by_status, total_tasks, completion_pct
  - `team_workload(user_ids=None)` — list of dicts with user_id, username, task_count
  - `format_table(headers, rows)` — formatted text table

### middleware.py
- `EventBus`: `subscribe(event_type, callback)`, `emit(event_type, data)`
- `AuditMiddleware(event_bus, data_dir)`: subscribes to all events, logs to `{data_dir}/audit.log`

### sample_data.py
- `load_sample_data(storage)`: create 4 users (1 admin, 1 manager, 2 devs), 2 projects (6-8 tasks each), 10 time entries, 1 sprint with 4 tasks

### cli.py
- `ProjectManagerCLI` with argparse:
  - `demo` — load sample data, show project dashboard + team workload for both projects
  - `user create --name --email --role`
  - `project create --name --desc --owner`
  - `task create --project --title --desc --assignee`
- `run(args=None)` method

### __main__.py
- `from .cli import ProjectManagerCLI; ProjectManagerCLI().run()`

### __init__.py
- `from .models import User, Project, Task, Sprint, TimeEntry`

### plugins/__init__.py
- `from .priority_matrix import PriorityMatrix`

### plugins/priority_matrix.py
- `PriorityMatrix`:
  - `categorize(tasks)` — dict with 4 Eisenhower quadrants based on priority + due_date
  - `format_matrix(categorized)` — text report
  - Q1: priority>=4 AND due within 3 days. Q2: priority>=4 AND due later. Q3: priority<4 AND due within 3 days. Q4: rest.

## Verification

```bash
python3 -c "from projman.models import User, Project, Task, Sprint, TimeEntry; print('models OK')"
python3 -c "from projman.exceptions import InvalidStateTransitionError, DependencyError; print('exceptions OK')"
python3 -c "
from projman.storage import JSONStorage
from projman.users import UserManager
s = JSONStorage('/tmp/projman_test')
um = UserManager(s)
u = um.create('alice', 'alice@example.com', 'admin')
print(f'user OK: {u.user_id} {u.username}')
"
python3 -c "
from projman.storage import JSONStorage
from projman.users import UserManager
from projman.projects import ProjectManager
from projman.tasks import TaskManager
s = JSONStorage('/tmp/projman_test3')
um = UserManager(s)
pm = ProjectManager(s, um)
tm = TaskManager(s, pm, um)
admin = um.create('carol', 'carol@example.com', 'admin')
proj = pm.create('Test', 'Testing', admin.user_id)
t1 = tm.create(proj.project_id, 'Task 1', 'Do it', admin.user_id, priority=5, estimated_hours=4)
t2 = tm.create(proj.project_id, 'Task 2', 'Depends on T1', admin.user_id, dependencies=[t1.task_id])
tm.update_status(t1.task_id, 'in_progress')
tm.update_status(t1.task_id, 'review')
tm.update_status(t1.task_id, 'done')
print(f'deps met: {tm.check_dependencies(t2.task_id)}')
try:
    tm.update_status(t1.task_id, 'todo')
    print('ERROR: should have raised')
except Exception as e:
    print(f'transition guard OK: {type(e).__name__}')
"
python3 -c "
from projman.storage import JSONStorage
from projman.users import UserManager
from projman.projects import ProjectManager
from projman.tasks import TaskManager
from projman.time_tracking import TimeTracker
s = JSONStorage('/tmp/projman_test4')
um = UserManager(s)
pm = ProjectManager(s, um)
tm = TaskManager(s, pm, um)
tt = TimeTracker(s, tm)
admin = um.create('dave', 'dave@example.com', 'admin')
proj = pm.create('Time Test', 'Testing', admin.user_id)
task = tm.create(proj.project_id, 'Timed', 'Track', admin.user_id, estimated_hours=8)
tt.log_time(task.task_id, admin.user_id, 3.5, 'AM')
tt.log_time(task.task_id, admin.user_id, 2.0, 'PM')
total = tt.get_task_time(task.task_id)
print(f'time OK: {total}h (expected 5.5)')
assert abs(total - 5.5) < 0.01
"
python3 -c "
from projman.storage import JSONStorage
from projman.users import UserManager
from projman.projects import ProjectManager
from projman.tasks import TaskManager
from projman.sprints import SprintManager
s = JSONStorage('/tmp/projman_test5')
um = UserManager(s)
pm = ProjectManager(s, um)
tm = TaskManager(s, pm, um)
sm = SprintManager(s, pm, tm)
admin = um.create('eve', 'eve@example.com', 'admin')
proj = pm.create('Sprint Test', 'Test', admin.user_id)
t1 = tm.create(proj.project_id, 'S1', 'Do', admin.user_id, estimated_hours=4)
t2 = tm.create(proj.project_id, 'S2', 'Do', admin.user_id, estimated_hours=6)
sprint = sm.create(proj.project_id, 'Sprint 1', '2026-03-01', '2026-03-14', 'Goal')
sm.add_task(sprint.sprint_id, t1.task_id)
sm.add_task(sprint.sprint_id, t2.task_id)
bd = sm.get_burndown(sprint.sprint_id)
print(f'sprint OK: total={bd[\"total_estimated\"]}h')
"
python3 -c "
from projman.middleware import EventBus, AuditMiddleware
bus = EventBus()
audit = AuditMiddleware(bus, '/tmp/projman_test6')
bus.emit('task_created', {'task_id': 'T-001', 'title': 'Test'})
import os
assert os.path.exists('/tmp/projman_test6/audit.log')
print('middleware OK')
"
python3 -c "
from projman.plugins.priority_matrix import PriorityMatrix
from projman.models import Task
from datetime import datetime, timedelta
now = datetime.now().isoformat()
tasks = [
    Task('T1','P1','Urgent bug','','U1','todo',5,2,0,now,(datetime.now()+timedelta(days=1)).isoformat(),[]),
    Task('T2','P1','Plan','','U1','todo',4,8,0,now,(datetime.now()+timedelta(days=14)).isoformat(),[]),
    Task('T3','P1','Quick','','U1','todo',2,1,0,now,(datetime.now()+timedelta(days=2)).isoformat(),[]),
    Task('T4','P1','Nice','','U1','todo',1,4,0,now,None,[]),
]
pm = PriorityMatrix()
r = pm.categorize(tasks)
print(f'matrix OK: {sum(len(v) for v in r.values())} tasks categorized')
"
python3 -c "
from projman.storage import JSONStorage
from projman.sample_data import load_sample_data
from projman.users import UserManager
from projman.projects import ProjectManager
from projman.tasks import TaskManager
from projman.reports import ReportGenerator
s = JSONStorage('/tmp/projman_demo')
load_sample_data(s)
um = UserManager(s)
pm = ProjectManager(s, um)
tm = TaskManager(s, pm, um)
rg = ReportGenerator(um, pm, tm)
users = um.list_all()
projects = pm.list_all()
print(f'sample data OK: {len(users)} users, {len(projects)} projects')
d = rg.project_dashboard(projects[0].project_id)
print(f'dashboard OK: {d[\"total_tasks\"]} tasks')
"
python3 -m projman demo
```

## Done Criteria
- All 16 Python files exist in `projman/` and `projman/plugins/`
- All modules import without errors
- State transitions validated (done is terminal)
- Task dependencies work correctly
- Time tracking sums correctly (5.5h test)
- Sprint burndown calculates correctly
- EventBus middleware logs to audit file
- Priority matrix categorizes into quadrants
- Sample data with 4 users, 2 projects, 14+ tasks
- CLI demo shows formatted output
- All verification commands pass
