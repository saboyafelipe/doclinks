// Named character references that matter for anchors. Symbols are removed from
// anchors, so they need no value; letters need theirs.

const SYMBOLS = new Set(
  ('amp lt gt quot apos nbsp iexcl cent pound curren yen brvbar sect uml copy laquo not shy reg macr deg ' +
    'plusmn sup1 sup2 sup3 acute para middot cedil raquo frac14 frac12 frac34 iquest times divide ' +
    'ndash mdash lsquo rsquo sbquo ldquo rdquo bdquo dagger Dagger bull hellip permil prime Prime lsaquo ' +
    'rsaquo oline frasl euro trade larr uarr rarr darr harr lArr uArr rArr dArr hArr forall part exist ' +
    'empty nabla isin notin ni prod sum minus lowast radic prop infin ang and or cap cup int there4 sim ' +
    'cong asymp ne equiv le ge sub sup nsub sube supe oplus otimes perp sdot loz spades clubs hearts ' +
    'diams ensp emsp thinsp check star starf phone colon comma period excl num dollar percnt lpar rpar ' +
    'ast plus sol semi equals quest commat lsqb lbrack bsol rsqb rbrack Hat grave lcub lbrace vert verbar ' +
    'rcub rbrace').split(' '),
);

const LETTERS = {
  AElig: 'Æ', aelig: 'æ', OElig: 'Œ', oelig: 'œ', Oslash: 'Ø', oslash: 'ø', szlig: 'ß',
  ETH: 'Ð', eth: 'ð', THORN: 'Þ', thorn: 'þ', ordf: 'ª', ordm: 'º', micro: 'µ', fnof: 'ƒ',
  lowbar: '_', hyphen: '\u2010', zwj: '\u200D', zwnj: '\u200C',
};

const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega';
GREEK.split(' ').forEach((name, index) => {
  LETTERS[name] = String.fromCodePoint(0x3b1 + index);
  if (name !== 'sigmaf') {
    LETTERS[name[0].toUpperCase() + name.slice(1)] = String.fromCodePoint(0x391 + index);
  }
});

const ACCENTS = {
  grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303',
  uml: '\u0308', ring: '\u030A', cedil: '\u0327', caron: '\u030C',
};
const ACCENTED = new RegExp(`^([A-Za-z])(${Object.keys(ACCENTS).join('|')})$`);

/** Decodes `&name;`, `&#10;` or `&#x0A;`. A symbol becomes `&`; an unknown name stays as it is. */
export function decodeEntity(entity) {
  const name = entity.slice(1, -1);
  if (name.startsWith('#')) {
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD';
  }
  if (SYMBOLS.has(name)) return '&';
  if (Object.hasOwn(LETTERS, name)) return LETTERS[name];
  const accented = ACCENTED.exec(name);
  return accented ? (accented[1] + ACCENTS[accented[2]]).normalize('NFC') : entity;
}
