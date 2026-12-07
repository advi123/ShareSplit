from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional
from pydantic import BaseModel, Field


class PersonalExpenseCreate(BaseModel):
    date: str
    description: str = Field(..., min_length=1, max_length=200)
    category: str = "Other"
    amount: Decimal = Field(..., gt=0)
    notes: Optional[str] = None


class PersonalExpenseUpdate(BaseModel):
    date: Optional[str] = None
    description: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[str] = None
    amount: Optional[Decimal] = Field(None, gt=0)
    notes: Optional[str] = None


class TrackerEntry(BaseModel):
    id: str
    source_type: Literal["group", "personal"]
    date: str
    description: str
    category: str
    my_share: float
    total_amount: float
    group_id: Optional[str] = None
    group_name: Optional[str] = None
    group_type: Optional[str] = None
    paid_by_name: Optional[str] = None
    i_paid: float = 0.0
    is_settled: bool = False
    split_type: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class CategoryBreakdownItem(BaseModel):
    category: str
    amount: float
    count: int
    percentage: float


class MyTrackerResponse(BaseModel):
    month: str
    currency: str
    total_spent: float
    group_share_total: float
    personal_total: float
    expense_count: int
    category_breakdown: list[CategoryBreakdownItem]
    entries: list[TrackerEntry]
