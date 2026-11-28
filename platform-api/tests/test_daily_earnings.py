"""Monthly publisher earnings, admin list filters, session renewal and case emails."""
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select

from app.models.platform import DailyEarning, EligibleView, FinancialSnapshot, Order
from app.services import billing
from app.services.policy import month_now
from tests.test_moderation import reported
from tests.test_platform import account, admin, mock_payments, public_book  # noqa: F401  (fixtures)


def mid_month(month: str) -> datetime:
    return datetime.strptime(month + "-15 06:00", "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)


async def test_month_pool_is_the_whole_months_income_split_by_listens(client, db_session, owner_tokens, other_tokens, admin):
    first, _ = await account(client)
    second, _ = await account(client, email="second@example.com", username="seconduser")
    owner, other = UUID(owner_tokens['user']['id']), UUID(other_tokens['user']['id'])
    book = await public_book(db_session, owner_tokens['user'])
    other_book = await public_book(db_session, other_tokens['user'])
    last = billing.previous_month(month_now())
    # Two subscriptions paid last month: the whole 450 BDT is last month's income.
    for key, user, amount in (("m-1", first, "150"), ("y-1", second, "300")):
        db_session.add(Order(user_id=UUID(user['id']), kind='subscription', months=1, amount=Decimal(amount),
                             status='success', idempotency_key=key, updated_at=mid_month(last)))
    # The owner has two of last month's three eligible listens.
    db_session.add_all([
        EligibleView(user_id=UUID(first['id']), audiobook_id=book.id, publisher_id=owner, month=last),
        EligibleView(user_id=UUID(second['id']), audiobook_id=book.id, publisher_id=owner, month=last),
        EligibleView(user_id=UUID(first['id']), audiobook_id=other_book.id, publisher_id=other, month=last),
    ])
    await db_session.commit()

    assert last in await billing.close_due_months(db_session)
    assert await billing.close_due_months(db_session) == []  # idempotent
    snapshot = await db_session.get(FinancialSnapshot, last)
    assert snapshot.revenue == Decimal('450') and snapshot.publisher_pool == Decimal('315.00')
    assert snapshot.platform_share == Decimal('135.00') and snapshot.policy["mode"] == "spread"
    assert await billing.balance(db_session, owner) == Decimal('210.00')
    assert await billing.balance(db_session, other) == Decimal('105.00')
    # Nothing is credited day by day any more.
    assert await db_session.scalar(select(func.count()).select_from(DailyEarning)) == 0


async def test_yearly_plan_is_spread_over_its_twelve_months(client, db_session, owner_tokens, admin, mock_payments):
    listener, _ = await account(client)
    owner = UUID(owner_tokens['user']['id'])
    book = await public_book(db_session, owner_tokens['user'])
    last = billing.previous_month(month_now())
    yearly = Order(user_id=UUID(listener['id']), kind='subscription', months=12, amount=Decimal('1100'),
                   status='success', idempotency_key='yearly', updated_at=mid_month(last))
    db_session.add(yearly)
    db_session.add(EligibleView(user_id=UUID(listener['id']), audiobook_id=book.id, publisher_id=owner, month=last))
    db_session.add(EligibleView(user_id=UUID(listener['id']), audiobook_id=book.id, publisher_id=owner, month=month_now()))
    await db_session.commit()

    # The 12 shares add up to the price exactly; the first month takes the leftover paisa.
    shares = [billing.monthly_share(Decimal('1100'), 12, i) for i in range(12)]
    assert sum(shares) == Decimal('1100') and shares[0] == Decimal('91.74') and shares[1] == Decimal('91.66')
    assert billing.covered_months(yearly)[0] == last and len(billing.covered_months(yearly)) == 12

    await billing.close_due_months(db_session)
    snapshot = await db_session.get(FinancialSnapshot, last)
    assert snapshot.revenue == Decimal('91.74') and snapshot.publisher_pool == Decimal('64.22')
    # This month gets its own share too, not nothing.
    assert await billing.month_revenue(db_session, month_now()) == Decimal('91.66')
    assert (await billing.month_estimate(db_session, owner))["pool"] == "64.16"
    # A covered month is closed, so the order can no longer be adjusted.
    body = {'order_id': str(yearly.id), 'amount': '10.00', 'kind': 'refund',
            'reason': 'Refund after the first month closed', 'reference': 'yearly-refund'}
    assert (await client.post('/api/v1/admin/adjustments', headers=admin, json=body)).status_code == 409


async def test_this_month_estimate_uses_this_months_income(client, db_session, owner_tokens, admin):
    listener, _ = await account(client)
    owner = UUID(owner_tokens['user']['id'])
    book = await public_book(db_session, owner_tokens['user'])
    db_session.add(Order(user_id=UUID(listener['id']), kind='subscription', months=1, amount=Decimal('150'),
                         status='success', idempotency_key='now', updated_at=datetime.now(timezone.utc)))
    db_session.add(EligibleView(user_id=UUID(listener['id']), audiobook_id=book.id, publisher_id=owner, month=month_now()))
    await db_session.commit()
    estimate = await billing.month_estimate(db_session, owner)
    assert estimate["mode"] == "monthly" and estimate["pool"] == "105.00" and estimate["estimated"] == "105.00"
    # Not credited before the month ends.
    assert await billing.balance(db_session, owner) == 0


async def test_month_that_started_daily_finishes_daily(client, db_session, owner_tokens, admin):
    last = billing.previous_month(month_now())
    db_session.add(DailyEarning(day=last + "-01", revenue=Decimal('10'), publisher_pool=Decimal('7'),
                                allocated=Decimal('0'), listens=0))
    await db_session.commit()
    await billing.close_due_months(db_session)
    days = await db_session.scalar(select(func.count()).select_from(DailyEarning).where(DailyEarning.day.like(last + "-%")))
    assert days >= 28
    snapshot = await db_session.get(FinancialSnapshot, last)
    assert snapshot.policy["mode"] == "daily" and snapshot.revenue == Decimal('10')
    # The current month never gets daily closes.
    assert not await db_session.scalar(select(func.count()).select_from(DailyEarning).where(
        DailyEarning.day.like(month_now() + "-%")))


async def test_admin_filters_serials_and_session_renewal(client, db_session, owner_tokens, admin):
    listener, headers = await account(client)
    users = (await client.get('/api/v1/admin/users?suspended=false&date_from=2020-01-01', headers=admin)).json()
    assert any(u['email'] == listener['email'] for u in users) and 'published_books' in users[0]
    assert (await client.get('/api/v1/admin/users?date_from=10-11-2026', headers=admin)).status_code == 422
    assert (await client.get('/api/v1/admin/audiobooks?access_tier=premium&moderated=false', headers=admin)).status_code == 200
    assert (await client.get('/api/v1/admin/channels?q=Stories', headers=admin)).status_code == 200
    assert (await client.get('/api/v1/admin/payments?status=success&date_to=2030-01-01', headers=admin)).status_code == 200
    audit = await client.get('/api/v1/admin/audit?group=payment&actor=system', headers=admin)
    assert audit.status_code == 200, audit.text

    renewed = await client.post('/api/v1/auth/session/renew', headers=headers)
    assert renewed.status_code == 200 and renewed.json()['access_token']
    await client.post('/api/v1/auth/logout', headers=headers)
    assert (await client.post('/api/v1/auth/session/renew', headers=headers)).status_code == 401


async def test_case_email_and_reporter_update(client, db_session, owner_tokens, admin):
    from app.models.notification import Notification
    _, _, report_id = await reported(client, db_session, owner_tokens)
    sent = await client.post(f'/api/v1/admin/reports/{report_id}/email', headers=admin,
                             json={"to": "both", "subject": "About your case", "message": "We are looking into it."})
    assert sent.status_code == 200, sent.text
    assert sent.json()['recipients'] == ['owner', 'reporter']
    dismissed = await client.post(f'/api/v1/admin/reports/{report_id}/dismiss', headers=admin, json={"note": ""})
    assert dismissed.status_code == 200
    kinds = set((await db_session.scalars(select(Notification.kind))).all())
    assert {'moderation.message', 'report.dismissed'} <= kinds
