def test_my_tracker_group_shares_and_personal_isolation(client, db):
    # 1. Register User A (creates Flat Alpha and Member A)
    reg_a = client.post("/api/auth/register", json={
        "email": "usera@example.com",
        "password": "password123",
        "name": "Alice",
        "group_name": "Flat Alpha"
    })
    assert reg_a.status_code == 201
    token_a = reg_a.json()["access_token"]
    group_id = reg_a.json()["active_group_id"]
    invite_code = reg_a.json()["groups"][0]["invite_code"]
    headers_a = {"Authorization": f"Bearer {token_a}", "X-Group-Id": group_id}

    # 2. Register User B and join Flat Alpha
    reg_b = client.post("/api/auth/register", json={
        "email": "userb@example.com",
        "password": "password123",
        "name": "Bob",
        "invite_code": invite_code
    })
    assert reg_b.status_code == 201
    token_b = reg_b.json()["access_token"]
    headers_b = {"Authorization": f"Bearer {token_b}", "X-Group-Id": group_id}

    # Fetch group members
    members_res = client.get("/api/members", headers=headers_a)
    assert members_res.status_code == 200
    members = members_res.json()
    alice_mem = next(m for m in members if m["name"] == "Alice")
    bob_mem = next(m for m in members if m["name"] == "Bob")

    # 3. Bob adds a simple shared expense (Groceries ₹300, split equally -> Alice ₹150)
    exp1 = client.post("/api/expenses", headers=headers_b, json={
        "date": "2026-12-04",
        "description": "Shared Groceries",
        "category": "Groceries",
        "type": "simple",
        "source": "manual",
        "paid_by": bob_mem["id"],
        "total_amount": 300.00,
        "participants": [alice_mem["id"], bob_mem["id"]]
    })
    assert exp1.status_code == 200

    # 4. Alice adds Rent marked as settled mid-way (₹10000, split equally -> Alice ₹5000)
    exp2 = client.post("/api/expenses", headers=headers_a, json={
        "date": "2026-12-01",
        "description": "December Rent",
        "category": "Rent",
        "type": "simple",
        "source": "manual",
        "paid_by": alice_mem["id"],
        "total_amount": 10000.00,
        "participants": [alice_mem["id"], bob_mem["id"]],
        "notes": '[SPLIT_META:{"isSettled":true,"splitType":"equal"}]'
    })
    assert exp2.status_code == 200

    # 5. Alice adds an itemized bill where item 1 is Alice-only (₹80) and item 2 is shared (₹100 -> ₹50)
    exp3 = client.post("/api/expenses", headers=headers_b, json={
        "date": "2026-12-03",
        "description": "Blinkit Snacks",
        "category": "Blinkit",
        "type": "itemized",
        "source": "manual",
        "paid_by": bob_mem["id"],
        "total_amount": 180.00,
        "participants": [alice_mem["id"], bob_mem["id"]],
        "items": [
            {"name": "Cold Coffee", "amount": 80.00, "participants": [alice_mem["id"]]},
            {"name": "Milk Pack", "amount": 100.00, "participants": [alice_mem["id"], bob_mem["id"]]}
        ]
    })
    assert exp3.status_code == 200

    # 6. Alice adds a private personal expense (₹120 Coffee)
    p1 = client.post("/api/my-tracker/personal", headers=headers_a, json={
        "date": "2026-12-04",
        "description": "Solo Cafe Latte",
        "category": "Food",
        "amount": 120.00,
        "notes": "Paid by cash"
    })
    assert p1.status_code == 201
    p1_id = p1.json()["id"]

    # 7. Verify Alice's Monthly Tracker for 2026-12:
    # Group shares = 150 (Groceries) + 5000 (Settled Rent) + 130 (Blinkit 80+50) = 5280
    # Personal = 120
    # Total = 5400
    tracker_a = client.get("/api/my-tracker?month=2026-12", headers=headers_a)
    assert tracker_a.status_code == 200
    data_a = tracker_a.json()
    assert data_a["group_share_total"] == 5280.0
    assert data_a["personal_total"] == 120.0
    assert data_a["total_spent"] == 5400.0
    assert data_a["expense_count"] == 4

    # 8. Verify Bob does NOT see Alice's personal expense!
    # Bob group shares = 150 (Groceries) + 5000 (Rent) + 50 (Blinkit milk) = 5200
    tracker_b = client.get("/api/my-tracker?month=2026-12", headers=headers_b)
    assert tracker_b.status_code == 200
    data_b = tracker_b.json()
    assert data_b["group_share_total"] == 5200.0
    assert data_b["personal_total"] == 0.0
    assert data_b["total_spent"] == 5200.0
    assert all(e["description"] != "Solo Cafe Latte" for e in data_b["entries"])

    # 9. Verify Bob cannot edit or delete Alice's personal expense
    bad_edit = client.put(f"/api/my-tracker/personal/{p1_id}", headers=headers_b, json={"amount": 10.0})
    assert bad_edit.status_code == 404
    bad_del = client.delete(f"/api/my-tracker/personal/{p1_id}", headers=headers_b)
    assert bad_del.status_code == 404

    # 10. Alice edits and then deletes her personal expense
    good_edit = client.put(f"/api/my-tracker/personal/{p1_id}", headers=headers_a, json={"amount": 150.0})
    assert good_edit.status_code == 200
    assert good_edit.json()["my_share"] == 150.0

    del_res = client.delete(f"/api/my-tracker/personal/{p1_id}", headers=headers_a)
    assert del_res.status_code == 200

    tracker_a_after = client.get("/api/my-tracker?month=2026-12", headers=headers_a)
    assert tracker_a_after.json()["personal_total"] == 0.0
    assert tracker_a_after.json()["total_spent"] == 5280.0
