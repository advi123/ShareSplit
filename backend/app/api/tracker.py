from datetime import datetime
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.auth_dependency import get_current_user
from app.models.user import User
from app.schemas.personal_expense import (
    PersonalExpenseCreate,
    PersonalExpenseUpdate,
    TrackerEntry,
    MyTrackerResponse,
)
import app.services.tracker_service as tracker_service

router = APIRouter(prefix="/my-tracker", tags=["my-tracker"])


@router.get("", response_model=MyTrackerResponse)
def read_monthly_tracker(
    month: str = Query(default_factory=lambda: datetime.utcnow().strftime("%Y-%m")),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch combined monthly group shares and private personal expenses for the logged-in user."""
    return tracker_service.get_monthly_tracker(db, user, month)


@router.post("/personal", response_model=TrackerEntry, status_code=status.HTTP_201_CREATED)
def add_personal_expense(
    expense_in: PersonalExpenseCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a private personal expense entry visible only to the logged-in user."""
    return tracker_service.create_personal_expense(db, user, expense_in)


@router.put("/personal/{expense_id}", response_model=TrackerEntry)
def edit_personal_expense(
    expense_id: str,
    expense_in: PersonalExpenseUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update a private personal expense entry owned by the logged-in user."""
    return tracker_service.update_personal_expense(db, user, expense_id, expense_in)


@router.delete("/personal/{expense_id}")
def remove_personal_expense(
    expense_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a private personal expense entry owned by the logged-in user."""
    return tracker_service.delete_personal_expense(db, user, expense_id)
