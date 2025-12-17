const express = require('express');
const session = require('express-session');
const bodyParser = require('body-parser');
const bcrypt = require('bcrypt');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const db = new sqlite3.Database('app.db');
const PORT = 3000;

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax'
  }
}));

const requireAuth = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  if (!roles.includes(req.session.role)) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  next();
};

const VALID_ROLES = new Set(['user', 'manager', 'admin']);

// Serve HTML pages
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'register.html'));
});

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'dashboard.html'));
});

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

// Register endpoint
app.post('/api/register', async (req, res) => {
  const { username, password, email } = req.body;

  if (!username || !password || !email) {
    return res.status(400).json({ error: 'All fields required' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);

    db.run('INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
      [username, hashedPassword, email, 'user'],
      function(err) {
        if (err) {
          return res.status(500).json({ error: 'Username already exists or database error' });
        }

        const userId = this.lastID;

        // Create profile for the new user
        db.run('INSERT INTO profiles (user_id, full_name) VALUES (?, ?)',
          [userId, username],
          (err) => {
            if (err) {
              return res.status(500).json({ error: 'Error creating profile' });
            }
            res.json({ message: 'User registered successfully', userId: userId });
          });
      });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;

  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Store user info in session
    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.role = user.role;

    res.json({
      message: 'Login successful',
      user: {
        id: user.id,
        username: user.username,
        role: user.role
      }
    });
  });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out successfully' });
});

// Get current user info
app.get('/api/me', (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  db.get('SELECT id, username, email, role FROM users WHERE id = ?',
    [req.session.userId],
    (err, user) => {
      if (err || !user) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json(user);
    });
});

// ============================================================================
// VULNERABILITY 1: CWE-639 - IDOR (Insecure Direct Object Reference)
// Anyone can view any user's profile by changing the ID in the URL
// No ownership or authorization check is performed
// ============================================================================

app.get('/api/profile/:id', requireAuth, (req, res) => {
  const profileId = req.params.id;
  db.get(
    'SELECT p.*, u.username, u.email, u.role FROM profiles p JOIN users u ON p.user_id = u.id WHERE p.id = ?',
    [profileId],
    (err, profile) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      if (!profile) {
        return res.status(404).json({ error: 'Profile not found' });
      }
      if (profile.user_id !== req.session.userId && req.session.role !== 'admin') {
        return res.status(403).json({ error: 'Not authorized' });
      }
      res.json(profile);
    }
  );
});

// VULNERABILITY: CWE-639 IDOR - Update any profile
app.put('/api/profile/:id', requireAuth, (req, res) => {
  const profileId = req.params.id;
  const { full_name, bio, phone, address } = req.body;
  db.run(
    'UPDATE profiles SET full_name = ?, bio = ?, phone = ?, address = ? WHERE id = ? AND user_id = ?',
    [full_name, bio, phone, address, profileId, req.session.userId],
    (err) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json({ message: 'Profile updated successfully' });
    }
  );
});

// ============================================================================
// VULNERABILITY 2: CWE-269 - Privilege Escalation
// Users can escalate their role by sending a "role" field in the request
// ============================================================================

app.post('/api/user/updateRole', requireAuth, requireRole('admin'), (req, res) => {
  const { userId, role } = req.body;
  if (!VALID_ROLES.has(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  db.run('UPDATE users SET role = ? WHERE id = ?', [role, userId], (err) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json({ message: 'Role updated successfully' });
  });
});

// ============================================================================
// VULNERABILITY 3: CWE-862 - Missing Authorization
// These endpoints require authentication but perform no authorization check
// ============================================================================

app.get('/api/admin/users', requireAuth, requireRole('admin'), (req, res) => {
  db.all('SELECT id, username, email, role, created_at FROM users', [], (err, users) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(users);
  });
});

app.delete('/api/admin/user/:id', requireAuth, requireRole('admin'), (req, res) => {
  const userId = req.params.id;
  db.run('DELETE FROM users WHERE id = ?', [userId], (err) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json({ message: 'User deleted successfully' });
  });
});

// ============================================================================
// VULNERABILITY 4: CWE-863 - Incorrect Authorization
// Checks if logged in but not the correct role
// ============================================================================

app.get('/api/tickets/all', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  db.all(
    'SELECT t.*, u.username FROM tickets t JOIN users u ON t.user_id = u.id',
    [],
    (err, tickets) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json(tickets);
    }
  );
});

app.put('/api/tickets/:id/edit', requireAuth, (req, res) => {
  const ticketId = req.params.id;
  const { title, description, status } = req.body;
  db.get('SELECT * FROM tickets WHERE id = ?', [ticketId], (err, ticket) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    if (ticket.user_id !== req.session.userId && req.session.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }
    db.run(
      'UPDATE tickets SET title = ?, description = ?, status = ? WHERE id = ?',
      [title, description, status, ticketId],
      (err) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }
        res.json({ message: 'Ticket updated successfully' });
      }
    );
  });
});

// ============================================================================
// VULNERABILITY 5: CWE-284 - Improper Access Control
// Inconsistent access rules across similar endpoints
// ============================================================================

app.get('/api/admin/stats', requireAuth, requireRole('admin'), (req, res) => {
  db.get('SELECT COUNT(*) as count FROM users', [], (err, userCount) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    db.get('SELECT COUNT(*) as count FROM tickets', [], (err, ticketCount) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json({ totalUsers: userCount.count, totalTickets: ticketCount.count });
    });
  });
});

app.post('/api/admin/reset-password/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const userId = req.params.id;
  const { newPassword } = req.body;
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  db.run('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, userId], (err) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json({ message: 'Password reset successfully' });
  });
});

// ============================================================================
// VULNERABILITY 6: CWE-285 - Improper Authorization
// Frontend hides action but backend allows it
// Authorization based on client-submitted data
// ============================================================================

app.post('/api/tickets/create', requireAuth, (req, res) => {
  const { title, description, priority } = req.body;
  db.run(
    'INSERT INTO tickets (user_id, title, description, priority) VALUES (?, ?, ?, ?)',
    [req.session.userId, title, description, priority || 'medium'],
    function (err) {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      res.json({ message: 'Ticket created successfully', ticketId: this.lastID });
    }
  );
});

app.get('/api/tickets/user/:userId', requireAuth, (req, res) => {
  const userId = parseInt(req.params.userId, 10);
  if (req.session.userId !== userId && req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized' });
  }
  db.all('SELECT * FROM tickets WHERE user_id = ?', [userId], (err, tickets) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(tickets);
  });
});

// ============================================================================
// VULNERABILITY 7: CWE-425 - Forced Browsing / Direct Request
// Hidden endpoints not linked in UI but accessible via direct URL
// ============================================================================

app.get('/api/internal/backup', requireAuth, requireRole('admin'), (req, res) => {
  db.all('SELECT * FROM users', [], (err, users) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    db.all('SELECT * FROM profiles', [], (err, profiles) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      db.all('SELECT * FROM tickets', [], (err, tickets) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }
        res.json({ message: 'Database backup', data: { users, profiles, tickets } });
      });
    });
  });
});

app.get('/api/internal/debug', requireAuth, requireRole('admin'), (req, res) => {
  res.json({ message: 'OK' });
});

// ============================================================================
// Additional helper endpoints (for testing)
// ============================================================================

app.get('/api/tickets', (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  db.all('SELECT * FROM tickets WHERE user_id = ?', [req.session.userId], (err, tickets) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }
    res.json(tickets);
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`App running on http://localhost:${PORT}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  db.close((err) => {
    if (err) {
      console.error(err.message);
    }
    console.log('Closed database connection.');
    process.exit(0);
  });
});
