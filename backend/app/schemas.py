"""API で受け取る形と、返す形。

仕様は docs/design/api.md、入力の条件は docs/design/database.md の3章。

入力の検査の文章は、日本語で ValueError に渡す(errors.py が、422 の message にする)。
"""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any

from pydantic import (
    BaseModel,
    ConfigDict,
    PlainSerializer,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic_core import InitErrorDetails, PydanticCustomError

UNITS = (
    "g",
    "kg",
    "ml",
    "L",
    "小さじ",
    "大さじ",
    "カップ",
    "杯",
    "個",
    "本",
    "枚",
    "かけ",
    "ブロック",
    "箱",
    "袋",
    "パック",
    "缶",
    "丁",
    "束",
    "少々",
    "適量",
)
# 数量を入れない単位
NO_QUANTITY_UNITS = ("少々", "適量")


# ---------- 入力の検査に使う小さな部品 ----------


def _trim(value: Any) -> Any:
    """文字列は、前後の空白(全角を含む)を除く。空なら None。文字列でなければ、そのまま返す。"""
    if isinstance(value, str):
        return value.strip() or None
    return value


def _optional_text(value: Any, label: str, limit: int) -> str | None:
    """任意の文字の項目。空なら None。長すぎれば ValueError。"""
    value = _trim(value)
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{label}は文字で入力してください")
    if len(value) > limit:
        raise ValueError(f"{label}は{limit}文字以内で入力してください")
    return value


def _required_text(value: Any, label: str, limit: int) -> str:
    """必須の文字の項目。空なら ValueError。"""
    text = _optional_text(value, label, limit)
    if text is None:
        raise ValueError(f"{label}を入力してください")
    return text


def _whole_number(value: Any, label: str, low: int, high: int) -> int | None:
    if value is None or value == "":
        return None
    # bool は int の仲間なので、先に除く。小数(30.5)も、整数ではない
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise ValueError(f"{label}は{low}〜{high}の整数で入力してください")
    return value


def _decimal(value: Any, label: str, high: Decimal, places: int) -> Decimal | None:
    if value is None or value == "":
        return None
    message = f"{label}は0より大きく{high}以下の数で、小数は{places}桁までにしてください"
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(message)
    number = Decimal(str(value))  # float の誤差を避けるため、文字を経由する
    if not number.is_finite() or number <= 0 or number > high:
        raise ValueError(message)
    exponent = number.as_tuple().exponent  # 有限の数なので、整数(小数の桁数のマイナス)
    if isinstance(exponent, int) and exponent < -places:
        raise ValueError(message)
    return number


def _json_number(value: Decimal | None) -> int | float | None:
    """Decimal は、そのままだと文字列になるため、JSON の数値にする。"""
    if value is None:
        return None
    return int(value) if value == value.to_integral_value() else float(value)


JsonNumber = Annotated[
    Decimal | None, PlainSerializer(_json_number, return_type=int | float | None)
]


def _utc_seconds(value: datetime) -> str:
    """DB の日時(UTC)を、秒まで・末尾 Z の形にする。"""
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


UtcDatetime = Annotated[datetime, PlainSerializer(_utc_seconds, return_type=str)]


def _error_at(loc: tuple, message: str, value: Any) -> ValidationError:
    """欄を指定した入力の誤り。"""
    return ValidationError.from_exception_data(
        "input",
        [InitErrorDetails(type=PydanticCustomError("value_error", message), loc=loc, input=value)],
    )


# ---------- 入力 ----------


class IngredientIn(BaseModel):
    # 項目が送られなかったときも検査して、「入力してください」の理由を返す
    model_config = ConfigDict(validate_default=True)

    name: str = ""
    quantity: Decimal | None = None
    unit: str | None = None
    grams: Decimal | None = None

    @field_validator("name", mode="before")
    @classmethod
    def check_name(cls, value: Any) -> str:
        return _required_text(value, "材料名", 100)

    @field_validator("quantity", mode="before")
    @classmethod
    def check_quantity(cls, value: Any) -> Decimal | None:
        return _decimal(value, "数量", Decimal("99999.99"), 2)

    @field_validator("unit", mode="before")
    @classmethod
    def check_unit(cls, value: Any) -> str | None:
        value = _trim(value)
        if value is not None and value not in UNITS:
            raise ValueError("単位は、一覧から選んでください")
        return value

    @field_validator("grams", mode="before")
    @classmethod
    def check_grams(cls, value: Any) -> Decimal | None:
        return _decimal(value, "グラム数", Decimal("999999.9"), 1)

    @model_validator(mode="after")
    def check_quantity_and_unit(self) -> "IngredientIn":
        # 数量と単位の組み合わせ(DB 設計の3章)
        if self.quantity is not None and self.unit is None:
            raise _error_at(("unit",), "単位を選んでください", self.unit)
        if self.quantity is not None and self.unit in NO_QUANTITY_UNITS:
            raise _error_at(("quantity",), "数量は空にしてください", self.quantity)
        if self.quantity is None and self.unit is not None and self.unit not in NO_QUANTITY_UNITS:
            raise _error_at(("quantity",), "数量を入力してください", self.quantity)
        return self


class StepIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    body: str = ""

    @field_validator("body", mode="before")
    @classmethod
    def check_body(cls, value: Any) -> str:
        return _required_text(value, "手順", 500)


class RecipeIn(BaseModel):
    # is_favorite など、決めていない項目は受け付けない(無視する)
    model_config = ConfigDict(validate_default=True)

    name: str = ""
    # 未指定(None)は、check_category が「カテゴリを選んでください」にする。検査のあとは、必ず整数
    category_id: int = None  # type: ignore[assignment]
    description: str | None = None
    cook_minutes: int | None = None
    servings: int | None = None
    ingredients: list[IngredientIn] = []
    steps: list[StepIn] = []

    @field_validator("name", mode="before")
    @classmethod
    def check_name(cls, value: Any) -> str:
        return _required_text(value, "レシピ名", 100)

    @field_validator("category_id", mode="before")
    @classmethod
    def check_category(cls, value: Any) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("カテゴリを選んでください")
        return value

    @field_validator("description", mode="before")
    @classmethod
    def check_description(cls, value: Any) -> str | None:
        return _optional_text(value, "説明", 1000)

    @field_validator("cook_minutes", mode="before")
    @classmethod
    def check_cook_minutes(cls, value: Any) -> int | None:
        return _whole_number(value, "調理時間", 1, 1440)

    @field_validator("servings", mode="before")
    @classmethod
    def check_servings(cls, value: Any) -> int | None:
        return _whole_number(value, "人数", 1, 100)

    @field_validator("ingredients")
    @classmethod
    def check_ingredients(cls, value: list[IngredientIn]) -> list[IngredientIn]:
        if not 1 <= len(value) <= 50:
            raise ValueError("材料は1〜50件で入力してください")
        return value

    @field_validator("steps")
    @classmethod
    def check_steps(cls, value: list[StepIn]) -> list[StepIn]:
        if not 1 <= len(value) <= 50:
            raise ValueError("手順は1〜50件で入力してください")
        return value


# ---------- 出力 ----------


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class IngredientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    quantity: JsonNumber
    unit: str | None
    grams: JsonNumber


class StepOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    body: str


class RecipeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: CategoryOut
    description: str | None
    cook_minutes: int | None
    servings: int | None
    is_favorite: bool
    ingredients: list[IngredientOut]
    steps: list[StepOut]
    created_at: UtcDatetime
    updated_at: UtcDatetime


class RecipeListItem(BaseModel):
    """一覧の1件。材料と手順は含めない。"""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: CategoryOut
    cook_minutes: int | None
    is_favorite: bool


class FavoriteIn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    # 未指定(None)は、check_is_favorite が弾く。検査のあとは、必ず true か false
    is_favorite: bool = None  # type: ignore[assignment]

    @field_validator("is_favorite", mode="before")
    @classmethod
    def check_is_favorite(cls, value: Any) -> bool:
        if not isinstance(value, bool):
            raise ValueError("お気に入りは、true か false で指定してください")
        return value


class FavoriteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    is_favorite: bool


class ExportRecipe(BaseModel):
    """書き出しの1件。id と日時は含めない。カテゴリは、番号ではなく名前。"""

    model_config = ConfigDict(from_attributes=True)

    name: str
    category: str
    description: str | None
    cook_minutes: int | None
    servings: int | None
    is_favorite: bool
    ingredients: list[IngredientOut]
    steps: list[StepOut]

    @field_validator("category", mode="before")
    @classmethod
    def category_name(cls, value: Any) -> Any:
        return getattr(value, "name", value)
