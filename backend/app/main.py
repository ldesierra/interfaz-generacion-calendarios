from fastapi import FastAPI

from backend.app.api import calendar, cases, changes, defaults, jobs, validation

app = FastAPI(title="Interfaz de calendarios")
app.include_router(cases.router)
app.include_router(changes.router)
app.include_router(calendar.router)
app.include_router(jobs.router)
app.include_router(defaults.router)
app.include_router(validation.router)
