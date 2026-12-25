import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlayerCsv } from './cricket-csv';
test('CSV import supports quoting, escaped quotes, CRLF, optional fields and role aliases', () => {
  const rows = parsePlayerCsv(
    '\uFEFFname,nationality,role,availability,photoUrl\r\n"Player, One",India,All-rounder,injured,\r\n"Player ""Two""",Australia,Wicketkeeper,,\r\n',
  );
  assert.equal(rows[0].name, 'Player, One');
  assert.equal(rows[0].role, 'ALL_ROUNDER');
  assert.equal(rows[0].availability, 'INJURED');
  assert.equal(rows[1].name, 'Player "Two"');
  assert.equal(rows[1].role, 'WICKETKEEPER');
  assert.equal(rows[1].availability, 'AVAILABLE');
});
test('CSV import rejects missing columns, unknown role, malformed quotes and wrong columns', () => {
  assert.throws(() => parsePlayerCsv('name,role\nA,BATTER'));
  assert.throws(() => parsePlayerCsv('name,nationality,role\nA,India,UNKNOWN'));
  assert.throws(() => parsePlayerCsv('name,nationality,role\n"A,India,BATTER'));
  assert.throws(() => parsePlayerCsv('name,nationality,role\nA,India,BATTER,extra'));
});
