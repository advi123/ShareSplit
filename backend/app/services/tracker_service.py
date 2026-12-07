from collections import defaultdict
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import json
import re
import uuid
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, selectinload
from app.models.user import User, UserGroup
from app.models.group import Group
from app.models.member import Member
from app.models.expense import Expense
from app.models.expense_item import ExpenseItem
from app.models.personal_expense import PersonalExpense
from app.schemas.personal_expense import (
    PersonalExpenseCreate,
    PersonalExpenseUpdate,
    TrackerEntry,
    CategoryBreakdownItem,
    MyTrackerResponse,
)
from app.utils.calculations import split_amount_equally


def _parse_split_meta(notes: str | None) -> tuple[dict, str | None]:
    """Extract [SPLIT_META:...] dictionary and clean human-readable notes."""
    if not notes:
        return {}, None
    match = re.search(r"\[SPLIT_META:(.*?)\]", notes)
    if not match:
        return {}, notes.strip() or None
    try:
        meta = json.loads(match.group(1))
    except Exception:
        meta = {}
    clean_notes = re.sub(r"\[SPLIT_META:.*?\]", "", notes).strip() or None
    return meta, clean_notes


def _get_user_groups_and_members(db: Session, user: User) -> tuple[dict[str, Group], dict[str, set[str]]]:
    """
    Find every group the logged-in user belongs to and all Member IDs
    representing that user inside each group.
    """
    ugs = (
        db.query(UserGroup, Group)
        .join(Group, UserGroup.group_id == Group.id)
        .filter(UserGroup.user_id == user.id, UserGroup.is_active == True)
        .all()
    )
    groups_map: dict[str, Group] = {grp.id: grp for _, grp in ugs}

    # Also include any group where a Member row is explicitly linked to user.id
    explicit_members = db.query(Member).filter(Member.user_id == user.id).all()
    for m in explicit_members:
        if m.group_id not in groups_map and m.group:
            groups_map[m.group_id] = m.group

    if not groups_map:
        return {}, {}

    all_group_ids = list(groups_map.keys())
    group_members = db.query(Member).filter(Member.group_id.in_(all_group_ids)).all()

    user_name_lower = (user.name or "").strip().lower()
    member_ids_by_group: dict[str, set[str]] = defaultdict(set)

    for m in group_members:
        if m.user_id == user.id:
            member_ids_by_group[m.group_id].add(m.id)
        elif m.user_id is None and user_name_lower and (m.name or "").strip().lower() == user_name_lower:
            # Safe fallback for legacy unlinked member rows matching user's exact name inside their own group
            member_ids_by_group[m.group_id].add(m.id)

    return groups_map, member_ids_by_group


def _compute_expense_user_share(expense: Expense, my_member_ids: set[str]) -> tuple[Decimal, Decimal, dict, str | None]:
    """
    Compute (my_share, i_paid, meta, clean_notes) for a single group expense.
    Includes mid-way settled expenses (e.g., rent) because they are still real monthly expenses.
    """
    meta, clean_notes = _parse_split_meta(expense.notes)
    paid_by_map = meta.get("paidByMap")
    custom_shares = meta.get("customShares")

    # 1. Compute how much I paid out of pocket
    i_paid = Decimal("0.00")
    if paid_by_map and isinstance(paid_by_map, dict) and len(paid_by_map) > 0:
        for m_id in my_member_ids:
            if m_id in paid_by_map:
                i_paid += Decimal(str(paid_by_map[m_id] or 0))
    elif expense.paid_by in my_member_ids:
        i_paid = Decimal(str(expense.total_amount))

    # 2. Compute my personal share of the expense
    my_share = Decimal("0.00")
    if custom_shares and isinstance(custom_shares, dict) and len(custom_shares) > 0:
        for m_id in my_member_ids:
            if m_id in custom_shares:
                my_share += Decimal(str(custom_shares[m_id] or 0))
    elif expense.type in ("simple", "custom", "manual") or not expense.items:
        parts = expense.participants or []
        if len(parts) > 0:
            shares = split_amount_equally(Decimal(str(expense.total_amount)), len(parts))
            for idx, p in enumerate(parts):
                if p.id in my_member_ids:
                    my_share += shares[idx]
    elif expense.type == "itemized":
        for item in expense.items:
            item_parts = item.participants or []
            if len(item_parts) > 0:
                shares = split_amount_equally(Decimal(str(item.amount)), len(item_parts))
                for idx, p in enumerate(item_parts):
                    if p.id in my_member_ids:
                        my_share += shares[idx]

    my_share = my_share.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    i_paid = i_paid.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return my_share, i_paid, meta, clean_notes


def get_monthly_tracker(db: Session, user: User, month: str) -> MyTrackerResponse:
    """
    Aggregate all personal expenses + auto-synced group shares for `month` (YYYY-MM).
    """
    # Validate / normalize month format
    clean_month = (month or "").strip()
    if not re.match(r"^\d{4}-\d{2}$", clean_month):
        clean_month = datetime.utcnow().strftime("%Y-%m")

    groups_map, member_ids_by_group = _get_user_groups_and_members(db, user)

    entries: list[TrackerEntry] = []
    group_share_total = Decimal("0.00")
    personal_total = Decimal("0.00")
    category_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    category_counts: dict[str, int] = defaultdict(int)

    currency = "₹"
    if groups_map:
        first_group = next(iter(groups_map.values()))
        currency = first_group.currency or "₹"

    # 1. Auto-sync group expenses for the logged-in user in this month
    active_group_ids = [gid for gid, mids in member_ids_by_group.items() if mids]
    if active_group_ids:
        group_expenses = (
            db.query(Expense)
            .options(
                selectinload(Expense.participants),
                selectinload(Expense.payer),
                selectinload(Expense.items).selectinload(ExpenseItem.participants),
            )
            .filter(
                Expense.group_id.in_(active_group_ids),
                Expense.date.like(f"{clean_month}-%"),
            )
            .all()
        )

        for exp in group_expenses:
            my_mids = member_ids_by_group.get(exp.group_id, set())
            if not my_mids:
                continue

            my_share, i_paid, meta, clean_notes = _compute_expense_user_share(exp, my_mids)
            if my_share <= Decimal("0.00"):
                continue

            grp = groups_map.get(exp.group_id)
            payer_name = exp.payer.name if exp.payer else "Member"
            split_type = meta.get("splitType") or exp.type
            is_settled = bool(meta.get("isSettled", False))

            group_share_total += my_share
            cat = exp.category or "Other"
            category_totals[cat] += my_share
            category_counts[cat] += 1

            entries.append(
                TrackerEntry(
                    id=exp.id,
                    source_type="group",
                    date=exp.date,
                    description=exp.description,
                    category=cat,
                    my_share=float(my_share),
                    total_amount=float(Decimal(str(exp.total_amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                    group_id=exp.group_id,
                    group_name=grp.name if grp else "Group",
                    group_type=grp.group_type if grp else "home",
                    paid_by_name=payer_name,
                    i_paid=float(i_paid),
                    is_settled=is_settled,
                    split_type=split_type,
                    notes=clean_notes,
                    created_at=exp.created_at or datetime.utcnow(),
                )
            )

    # 2. Fetch private personal expenses for this user & month
    personal_rows = (
        db.query(PersonalExpense)
        .filter(
            PersonalExpense.user_id == user.id,
            PersonalExpense.date.like(f"{clean_month}-%"),
        )
        .all()
    )

    for p in personal_rows:
        amt = Decimal(str(p.amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        personal_total += amt
        cat = p.category or "Other"
        category_totals[cat] += amt
        category_counts[cat] += 1

        entries.append(
            TrackerEntry(
                id=p.id,
                source_type="personal",
                date=p.date,
                description=p.description,
                category=cat,
                my_share=float(amt),
                total_amount=float(amt),
                paid_by_name=user.name,
                i_paid=float(amt),
                is_settled=True,
                split_type="personal",
                notes=p.notes,
                created_at=p.created_at or datetime.utcnow(),
            )
        )

    # Sort newest date first, then newest created_at first
    entries.sort(key=lambda e: (e.date, e.created_at), reverse=True)

    total_spent = (group_share_total + personal_total).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    breakdown: list[CategoryBreakdownItem] = []
    if total_spent > Decimal("0.00"):
        for cat, amt in sorted(category_totals.items(), key=lambda kv: kv[1], reverse=True):
            pct = float(((amt / total_spent) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
            breakdown.append(
                CategoryBreakdownItem(
                    category=cat,
                    amount=float(amt.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                    count=category_counts[cat],
                    percentage=pct,
                )
            )

    return MyTrackerResponse(
        month=clean_month,
        currency=currency,
        total_spent=float(total_spent),
        group_share_total=float(group_share_total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        personal_total=float(personal_total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
        expense_count=len(entries),
        category_breakdown=breakdown,
        entries=entries,
    )


def create_personal_expense(db: Session, user: User, data: PersonalExpenseCreate) -> TrackerEntry:
    rec = PersonalExpense(
        id=f"pexp-{uuid.uuid4().hex[:8]}",
        user_id=user.id,
        date=data.date.strip(),
        description=data.description.strip(),
        category=(data.category or "Other").strip(),
        amount=Decimal(str(data.amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        notes=data.notes.strip() if data.notes else None,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)

    amt = float(Decimal(str(rec.amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    return TrackerEntry(
        id=rec.id,
        source_type="personal",
        date=rec.date,
        description=rec.description,
        category=rec.category,
        my_share=amt,
        total_amount=amt,
        paid_by_name=user.name,
        i_paid=amt,
        is_settled=True,
        split_type="personal",
        notes=rec.notes,
        created_at=rec.created_at or datetime.utcnow(),
    )


def update_personal_expense(db: Session, user: User, expense_id: str, data: PersonalExpenseUpdate) -> TrackerEntry:
    rec = (
        db.query(PersonalExpense)
        .filter(PersonalExpense.id == expense_id, PersonalExpense.user_id == user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Personal expense not found.")

    if data.date is not None:
        rec.date = data.date.strip()
    if data.description is not None:
        rec.description = data.description.strip()
    if data.category is not None:
        rec.category = data.category.strip() or "Other"
    if data.amount is not None:
        rec.amount = Decimal(str(data.amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if data.notes is not None:
        rec.notes = data.notes.strip() or None

    db.commit()
    db.refresh(rec)

    amt = float(Decimal(str(rec.amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    return TrackerEntry(
        id=rec.id,
        source_type="personal",
        date=rec.date,
        description=rec.description,
        category=rec.category,
        my_share=amt,
        total_amount=amt,
        paid_by_name=user.name,
        i_paid=amt,
        is_settled=True,
        split_type="personal",
        notes=rec.notes,
        created_at=rec.created_at or datetime.utcnow(),
    )


def delete_personal_expense(db: Session, user: User, expense_id: str) -> dict:
    rec = (
        db.query(PersonalExpense)
        .filter(PersonalExpense.id == expense_id, PersonalExpense.user_id == user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Personal expense not found.")

    db.delete(rec)
    db.commit()
    return {"status": "deleted", "id": expense_id}
