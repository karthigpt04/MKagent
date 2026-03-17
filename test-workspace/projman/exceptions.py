class ProjectNotFoundError(Exception):
    pass

class TaskNotFoundError(Exception):
    pass

class UserNotFoundError(Exception):
    pass

class DuplicateError(Exception):
    pass

class InvalidStateTransitionError(Exception):
    pass

class DependencyError(Exception):
    pass
