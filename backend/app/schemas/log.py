from pydantic import BaseModel, Field


class BulkDeleteRequest(BaseModel):
    log_ids: list[str] = Field(min_length=1, max_length=500)


class ClearLogsRequest(BaseModel):
    confirm: bool = False
