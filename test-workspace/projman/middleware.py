from typing import Dict, List, Callable, Any
import json
import os
from datetime import datetime

class EventBus:
    def __init__(self):
        self._subscribers: Dict[str, List[Callable]] = {}

    def subscribe(self, event_type: str, callback: Callable):
        if event_type not in self._subscribers:
            self._subscribers[event_type] = []
        self._subscribers[event_type].append(callback)

    def emit(self, event_type: str, data: Any):
        if event_type in self._subscribers:
            for callback in self._subscribers[event_type]:
                callback(data)

class AuditMiddleware:
    def __init__(self, event_bus: EventBus, data_dir: str = "data"):
        self.event_bus = event_bus
        self.data_dir = data_dir
        
        # Ensure audit log directory exists
        self.audit_dir = os.path.join(data_dir, "audit")
        os.makedirs(self.audit_dir, exist_ok=True)
        
        # Subscribe to all events
        event_bus.subscribe("user_created", self._log_user_created)
        event_bus.subscribe("project_created", self._log_project_created)
        event_bus.subscribe("task_created", self._log_task_created)
        event_bus.subscribe("task_status_updated", self._log_task_status_updated)
        event_bus.subscribe("time_logged", self._log_time_logged)
        event_bus.subscribe("sprint_created", self._log_sprint_created)
        event_bus.subscribe("sprint_task_added", self._log_sprint_task_added)

    def _log_user_created(self, data):
        self._write_audit_log("user_created", data)

    def _log_project_created(self, data):
        self._write_audit_log("project_created", data)

    def _log_task_created(self, data):
        self._write_audit_log("task_created", data)

    def _log_task_status_updated(self, data):
        self._write_audit_log("task_status_updated", data)

    def _log_time_logged(self, data):
        self._write_audit_log("time_logged", data)

    def _log_sprint_created(self, data):
        self._write_audit_log("sprint_created", data)

    def _log_sprint_task_added(self, data):
        self._write_audit_log("sprint_task_added", data)

    def _write_audit_log(self, event_type: str, data: Any):
        log_entry = {
            "timestamp": datetime.now().isoformat(),
            "event_type": event_type,
            "data": data
        }
        
        filename = f"{event_type}_{datetime.now().strftime('%Y%m%d')}.json"
        filepath = os.path.join(self.audit_dir, filename)
        
        # Append to file
        with open(filepath, "a") as f:
            f.write(json.dumps(log_entry) + "\n")
