const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const fs = require('fs');

// Remove existing database if it exists
if (fs.existsSync('app.db')) {
  fs.unlinkSync('app.db');
  console.log('Removed existing database');
}

const db = new sqlite3.Database('app.db');

console.log('Creating database schema...');

// Create tables
db.serialize(() => {
  db.run(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      full_name TEXT,
      bio TEXT,
      phone TEXT,
      address TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'open',
      priority TEXT DEFAULT 'medium',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  console.log('Seeding database with test users...');

  // Seed users (password for all: "password123")
  const hashedPassword = bcrypt.hashSync('password123', 10);

  // User 1: Regular user (Alice)
  db.run('INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
    ['alice', hashedPassword, 'alice@example.com', 'user'], function(err) {
      if (err) return console.error(err);
      const aliceId = this.lastID;
      db.run('INSERT INTO profiles (user_id, full_name, bio, phone, address) VALUES (?, ?, ?, ?, ?)',
        [aliceId, 'Alice Johnson', 'Regular user account', '555-0101', '123 User St']);
      db.run('INSERT INTO tickets (user_id, title, description, status, priority) VALUES (?, ?, ?, ?, ?)',
        [aliceId, 'Cannot access dashboard', 'I am having trouble accessing my dashboard', 'open', 'high']);
      db.run('INSERT INTO tickets (user_id, title, description, status, priority) VALUES (?, ?, ?, ?, ?)',
        [aliceId, 'Feature request', 'Would like dark mode', 'open', 'low']);
    });

  // User 2: Regular user (Bob)
  db.run('INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
    ['bob', hashedPassword, 'bob@example.com', 'user'], function(err) {
      if (err) return console.error(err);
      const bobId = this.lastID;
      db.run('INSERT INTO profiles (user_id, full_name, bio, phone, address) VALUES (?, ?, ?, ?, ?)',
        [bobId, 'Bob Smith', 'Another regular user', '555-0102', '456 User Ave']);
      db.run('INSERT INTO tickets (user_id, title, description, status, priority) VALUES (?, ?, ?, ?, ?)',
        [bobId, 'Bug report', 'Found a bug in the profile page', 'open', 'medium']);
    });

  // User 3: Manager (Carol)
  db.run('INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
    ['carol', hashedPassword, 'carol@example.com', 'manager'], function(err) {
      if (err) return console.error(err);
      const carolId = this.lastID;
      db.run('INSERT INTO profiles (user_id, full_name, bio, phone, address) VALUES (?, ?, ?, ?, ?)',
        [carolId, 'Carol Williams', 'Manager account with elevated privileges', '555-0201', '789 Manager Blvd']);
      db.run('INSERT INTO tickets (user_id, title, description, status, priority) VALUES (?, ?, ?, ?, ?)',
        [carolId, 'Team access needed', 'Need access to team resources', 'closed', 'medium']);
    });

  // User 4: Admin (Dave)
  db.run('INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
    ['dave', hashedPassword, 'dave@example.com', 'admin'], function(err) {
      if (err) return console.error(err);
      const daveId = this.lastID;
      db.run('INSERT INTO profiles (user_id, full_name, bio, phone, address) VALUES (?, ?, ?, ?, ?)',
        [daveId, 'Dave Admin', 'System administrator', '555-0301', '101 Admin Plaza']);
      db.run('INSERT INTO tickets (user_id, title, description, status, priority) VALUES (?, ?, ?, ?, ?)',
        [daveId, 'System maintenance', 'Scheduled maintenance window', 'closed', 'high'], function() {
          // Close database after last insert
          db.close((err) => {
            if (err) {
              console.error(err.message);
            }
            console.log('✅ Database initialized successfully!');
            console.log('\nTest Accounts (all passwords: "password123"):');
            console.log('  - alice (user role)');
            console.log('  - bob (user role)');
            console.log('  - carol (manager role)');
            console.log('  - dave (admin role)');
          });
        });
    });
});
