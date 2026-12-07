import assert from 'node:assert/strict';
import { hashPassword } from '../../jastiphub-backend/src/security.js';
import { usernameKey } from '../../jastiphub-backend/src/utils/username.js';

// Hanya database yang disimulasikan; route, service, hashing, dan upload memakai kode asli.
export async function testDatabase() {
  const password = 'ServerSplitTest123!';
  const user = {
    id: 'server-split-user',
    name: 'Server Split Test',
    handle: 'server-split-test',
    password_hash: await hashPassword(password),
    phone: '628123456789',
    avatar: '',
    city: 'Jakarta',
    is_demo: 0,
  };
  const sessions = new Map();
  const media = [];
  async function query(sql, values = []) {
    if (sql === 'SELECT 1') return [{ 1: 1 }];
    if (sql.includes('SELECT DISTINCT country FROM trips')) return [];
    if (sql.includes('SELECT COUNT(*) AS total FROM trips JOIN users')) return [{ total: 0 }];
    if (sql.includes('SELECT trips.* FROM trips JOIN users')) return [];
    if (sql.includes('FROM trip_contacts')) return [];
    if (sql.includes('FROM users WHERE handle_key = ?')) {
      return values[0] === usernameKey(user.handle) ? [user] : [];
    }
    if (sql.includes('FROM users WHERE id = ?') || sql.includes('SELECT users.*, scores.rating')) {
      return values[0] === user.id ? [user] : [];
    }
    if (sql.includes('INSERT INTO sessions')) {
      const [token_hash, user_id, csrf_token, expires_at] = values;
      sessions.set(token_hash, { token_hash, user_id, csrf_token, expires_at, is_demo: 0 });
      return { affectedRows: 1 };
    }
    if (sql.includes('FROM sessions JOIN users')) {
      const session = sessions.get(values[0]);
      return session ? [session] : [];
    }
    if (sql.includes('DELETE FROM sessions WHERE token_hash = ?')) {
      return { affectedRows: Number(sessions.delete(values[0])) };
    }
    if (sql.includes('INSERT INTO media')) {
      const [id, ownerId, purpose, filename, size] = values;
      assert.equal(ownerId, user.id);
      media.push({ id, ownerId, purpose, filename, size });
      return { affectedRows: 1 };
    }
    if (sql.includes('FROM trips JOIN saved_trips')) {
      assert.equal(values[0], user.id);
      return [];
    }
    throw new Error('SQL di luar cakupan fixture HTTP: ' + sql);
  }
  return {
    user,
    password,
    sessions,
    media,
    database: { query, transaction: (work) => work(query) },
  };
}
