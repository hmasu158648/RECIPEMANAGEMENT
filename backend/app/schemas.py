"""API で受け取る形と、返す形。仕様は docs/design/api.md。"""

from pydantic import BaseModel, ConfigDict


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
