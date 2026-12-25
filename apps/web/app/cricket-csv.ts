// A strict CSV reader supporting quoted fields, escaped quotes, CRLF and multiline values.
export function parsePlayerCsv(input: string) {
  if (input.length > 1024 * 1024) throw new Error('CSV must be under 1 MB');
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false,
    closed = false;
  const pushCell = () => {
    row.push(cell.trim());
    cell = '';
    closed = false;
  };
  const pushRow = () => {
    pushCell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += ch;
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      if (ch === ',') pushCell();
      else {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        pushRow();
      }
    } else if (ch === '"' && !cell.trim() && !closed) {
      cell = '';
      quoted = true;
    } else {
      if (closed && ch.trim()) throw new Error('Unexpected text after a quoted field');
      if (ch === '"') throw new Error('Unexpected quote in CSV field');
      cell += ch;
    }
  }
  if (quoted) throw new Error('Unclosed quote in CSV');
  if (cell || row.length || closed) pushRow();
  const header =
    rows.shift()?.map((value) => value.toLowerCase().replace(/[_ -]/g, '')) ?? [];
  if (
    !['name', 'nationality', 'role'].every((key) => header.includes(key)) ||
    new Set(header).size !== header.length
  )
    throw new Error('CSV requires unique name, nationality and role columns');
  if (!rows.length || rows.length > 500)
    throw new Error('Import 1–500 players at a time');
  const roleMap: Record<string, string> = {
    BATTER: 'BATTER',
    BOWLER: 'BOWLER',
    ALLROUNDER: 'ALL_ROUNDER',
    WICKETKEEPER: 'WICKETKEEPER',
  };
  return rows.map((values, index) => {
    if (values.length !== header.length)
      throw new Error('Row ' + (index + 2) + ' has the wrong number of columns');
    const get = (key: string) => values[header.indexOf(key)] || '';
    const name = get('name'),
      nationality = get('nationality');
    const role = roleMap[get('role').toUpperCase().replace(/[_ -]/g, '')];
    const availability = (get('availability') || 'AVAILABLE').toUpperCase();
    if (
      !name ||
      !nationality ||
      !role ||
      !['AVAILABLE', 'INJURED', 'UNAVAILABLE'].includes(availability)
    )
      throw new Error(
        'Invalid name, nationality, role or availability on row ' + (index + 2),
      );
    return { name, nationality, role, availability, photoUrl: get('photourl') };
  });
}
