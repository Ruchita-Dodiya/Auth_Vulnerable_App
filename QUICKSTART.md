# Quick Start Guide

## Setup (3 commands)

```bash
cd /Users/ruchita/Downloads/CT/vulnerable-app
npm install
npm run init-db
npm start
```

## Access

Open browser to: **http://localhost:3000**

## Test Accounts

All passwords: `password123`

- **alice** - user
- **bob** - user
- **carol** - manager
- **dave** - admin

## Quick Vulnerability Tests

### 1. IDOR - View Any Profile
```bash
# Login as alice, then:
curl http://localhost:3000/api/profile/2
# You can see bob's profile!
```

### 2. Privilege Escalation
```bash
# Login as alice, then:
curl -X POST http://localhost:3000/api/user/updateRole \
  -H "Content-Type: application/json" \
  -H "Cookie: connect.sid=YOUR_SESSION" \
  -d '{"role":"admin"}'
# You're now admin!
```

### 3. Missing Authorization
```bash
# No login needed:
curl http://localhost:3000/api/admin/users
# Returns all users!
```

### 4. Forced Browsing
```bash
# No login needed:
curl http://localhost:3000/api/internal/backup
# Full database dump!
```

## Using the Web UI

1. Login at http://localhost:3000/login
2. Go to Dashboard
3. Each card demonstrates a different vulnerability
4. Click buttons to exploit

## All Vulnerable Endpoints

| Endpoint | Vulnerability | Auth Required |
|----------|---------------|---------------|
| GET /api/profile/:id | IDOR | No |
| PUT /api/profile/:id | IDOR | No |
| POST /api/user/updateRole | Privilege Escalation | Yes |
| GET /api/admin/users | Missing Auth | No |
| DELETE /api/admin/user/:id | Missing Auth | No |
| GET /api/tickets/all | Incorrect Auth | Yes |
| PUT /api/tickets/:id/edit | Incorrect Auth | Yes |
| GET /api/admin/stats | Improper Access | Weak |
| POST /api/admin/reset-password/:id | Improper Access | No |
| POST /api/tickets/create | Improper Authorization | Yes |
| GET /api/tickets/user/:userId | Improper Authorization | No |
| GET /api/internal/backup | Forced Browsing | No |
| GET /api/internal/debug | Forced Browsing | No |
| POST /api/internal/execute | Forced Browsing | No |

## Security Agent Testing

This app should trigger detections for:

- ✅ IDOR vulnerabilities
- ✅ Privilege escalation
- ✅ Missing authorization
- ✅ Incorrect authorization
- ✅ Improper access control
- ✅ Client-side trust issues
- ✅ Hidden endpoint discovery

## Stop Server

Press `Ctrl+C`

## Reset Database

```bash
npm run init-db
```

## More Info

- Full documentation: `README.md`
- Vulnerability details: `VULNERABILITIES.json`
- Source code: `server.js` (all vulnerabilities marked with comments)
