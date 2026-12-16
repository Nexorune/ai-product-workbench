#!/usr/bin/env python3
"""Check the local workbench login and the resulting authenticated session."""
import http.cookiejar
import json
import urllib.request

base = "http://127.0.0.1:8860"
client = urllib.request.build_opener(
    urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
)
request = urllib.request.Request(
    base + "/login",
    data=json.dumps({"username": "1", "password": "1", "remember": False}).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)
with client.open(request, timeout=5) as response:
    assert response.status == 200 and json.load(response).get("success"), "Login failed"
with client.open(base + "/api/auth/user", timeout=5) as response:
    result = json.load(response)
    assert response.status == 200 and result.get("success") and result.get("user"), "Session failed"
print("PASS: local login and authenticated session")
