// Reads pasted notes and tables. Every non-blank part is stored or listed as unplaced.
(function (root) {
  const Model = typeof module !== 'undefined' ? require('./model.js') : root.Model;
  const HEADINGS = [
    [/^duck\b/i, 'Duck'], [/^\d+f options/i, 'Punish by frames'], [/^punish\b/i, 'Punish by frames'],
    [/^block and throw\b/i, 'Block and throw'], [/^unreactable (lows|airbornes)\b/i, 'Unreactable lows and airbornes'],
    [/^observe\b/i, 'Observe'],
  ];
  // A move number: 1 to 3 digits on their own, followed by its name or input.
  // Not after ">", "," or "+": there the digits belong to the input before them.
  const NUMBER = /(^|(?<![>,+]\s*)\s)(?=\d{1,3} +(?:-|\(|[A-Za-z]|\d+[,+>]))/g;
  const INPUT = /(?:\b(?:ws|WC) ?\d(?:\+\d)*|\bf,f,F\+\d|\b[dfbu]{1,2}\+?\d+(?:\+\d)*|\b\d(?=[,+]| ?>))(?: ?[,+>] ?\d(?:\+\d)*)*/i;

  const DOUBT = /\?|confirm|unclear|variation/i;

  function segments(line) {
    const at = [];
    NUMBER.lastIndex = 0;
    let m;
    while ((m = NUMBER.exec(line))) { at.push(m.index + m[1].length); NUMBER.lastIndex = m.index + m[1].length + 1; }
    if (!at.length) return { head: line, parts: [] };
    return { head: line.slice(0, at[0]).trim(), parts: at.map((s, i) => line.slice(s, at[i + 1]).trim()) };
  }

  // rows is their move list: a pasted command is taken as a move only where it can mean just one.
  function parseNotes(text, me, them, rows = []) {
    const moves = [], unplaced = [];
    let ask = 0;
    const skip = (t, why) => unplaced.push({ id: Model.uid(), text: t, why });
    let section = null; // the last heading, for lines that start with a move number. A blank line ends it.
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) { section = null; continue; }
      const found = HEADINGS.find(([re]) => re.test(line));
      const heading = found || (/^\d{1,3} +[A-Za-z]/.test(line) && !/^\d+ *(min|f\b)/i.test(line) ? section : null);
      section = found || heading;
      if (!heading) { skip(line, 'No move list heading on this line'); continue; }
      const { head, parts } = segments(line);
      if (head) skip(head, parts.length ? 'Heading text' : 'No move number found');
      for (const part of parts) {
        const number = part.match(/^\d+/)[0];
        const body = part.slice(number.length).replace(/^\s*-\s*/, ' ').trim();
        const input = body.match(INPUT);
        if (!input) { skip(part, 'No input found'); continue; }
        const rest = body.slice(input.index + input[0].length);
        const answer = rest.match(/(?:->|=)\s*(.+)$/);
        // The name is before the command, or after it: "1,2 - Left Right Combo = ...".
        const after = /^\s*[-–]\s+([A-Z].*?)\s*(?=->|=|$)/.exec(rest);
        const found = Model.meant(rows, input[0]), sure = found.length === 1;
        if (rows.length && !sure) ask++;
        moves.push(Model.move({
          by: them, vs: me, number, input: sure ? found[0][0] : input[0].trim(), group: heading[1], notes: part, drill: true,
          name: body.slice(0, input.index).replace(/[-–\s]+$/, '') || (after ? after[1] : ''),
          responses: answer ? [{ text: answer[1].trim(), alt: '' }] : [],
          // Doubtful wording, or a command you have still to pick, is never drilled until you confirm it.
          unconfirmed: DOUBT.test(part) || (rows.length > 0 && !sure),
        }));
      }
    }
    return { moves, unplaced, ask };
  }

  const field = (h) => /^(#|no\.?|number)$/i.test(h) ? 'number' : /^(move|name|move name)$/i.test(h) ? 'name'
    : /^(input|command|notation)$/i.test(h) ? 'input' : '';

  // Columns are split on tabs, "|" or two or more spaces. Never commas: inputs use them.
  function parseTable(text) {
    const lines = String(text).split(/\r?\n/).filter((l) => l.trim());
    const rows = [], unplaced = [];
    const skip = (t, why) => unplaced.push({ id: Model.uid(), text: t, why });
    if (!lines.length) return { rows, unplaced };
    const sep = lines[0].includes('\t') ? /\t/ : lines[0].includes('|') ? /\|/ : / {2,}/;
    // Outer pipes are only removed when the table has them, so an empty first cell stays a cell.
    const framed = lines[0].trim().startsWith('|');
    const cells = (l) => (framed ? l.trim().replace(/^\||\|$/g, '') : l).split(sep).map((c) => c.trim());
    const heads = cells(lines[0]);
    if (!heads.some((h) => field(h) === 'input')) {
      lines.forEach((l) => skip(l, 'The first line needs a column called Input or Command'));
      return { rows, unplaced };
    }
    for (const line of lines.slice(1)) {
      if (/^[\s|:-]+$/.test(line)) continue;
      const c = cells(line);
      if (sep.source === ' {2,}' && c.length !== heads.length) { skip(line, 'Columns don’t line up. Paste with tabs'); continue; }
      const row = { number: '', name: '', input: '', frames: {}, line };
      c.forEach((v, i) => {
        if (!v) return;
        const f = field(heads[i] || '');
        if (f && !row[f]) row[f] = v;
        else {
          let h = heads[i] || 'Column ' + (i + 1);
          while (h in row.frames) h += ' again';
          row.frames[h] = v;
        }
      });
      if (row.input) rows.push(row); else skip(line, 'No input in this row');
    }
    return { rows, unplaced };
  }

  // Adds new moves and fills empty fields. A different value is noted beside yours. With the character's move
  // list, a command that can't mean just one of its moves is added unconfirmed, for you to pick.
  function addTable(data, rows, by, mine = false, list = []) {
    let added = 0, filled = 0, ask = 0;
    for (const row of rows) {
      const found = Model.meant(list, row.input), sure = found.length === 1;
      const input = sure ? found[0][0] : row.input;
      const old = data.moves.find((m) => m.by === by && Model.command(m.input) === Model.command(input));
      if (!old) {
        const unconfirmed = list.length > 0 && !sure;
        if (unconfirmed) ask++;
        data.moves.push(Model.move({ by, mine, number: row.number, name: row.name, input, frames: row.frames, unconfirmed }));
        added++;
        continue;
      }
      const offer = (now, value, put, title) => {
        if (!now) { put(value); filled++; }
        else if (now !== value) {
          const line = 'Pasted table says ' + title + ': ' + value;
          if (!old.notes.split('\n').includes(line)) old.notes = old.notes ? old.notes + '\n' + line : line;
        }
      };
      for (const f of ['number', 'name']) if (row[f]) offer(old[f], row[f], (v) => { old[f] = v; }, f);
      for (const [h, v] of Object.entries(row.frames)) offer(old.frames[h], v, (x) => { old.frames[h] = x; }, h);
    }
    return { added, filled, ask };
  }

  const api = { DOUBT, parseNotes, parseTable, addTable };
  if (typeof module !== 'undefined') module.exports = api; else root.Importer = api;
})(this);
