/**
 * Лёгкий лемматизатор по правилам для фильтра примеров (CNT-03): словарь неправильных форм
 * и снятие окончаний. Кандидаты проверяются по словарю CEFR-J, поэтому ложные леммы
 * («bus» → «bu») отсекаются сами. Вместо spaCy — чтобы пайплайн работал на Node без Python.
 */

/** Неправильные формы: `форма:лемма|лемма`. Строкой, чтобы таблица оставалась компактной. */
const IRREGULAR_TABLE = `
  am:be is:be are:be was:be were:be been:be being:be has:have had:have does:do did:do
  done:do went:go gone:go said:say made:make got:get gotten:get took:take taken:take
  saw:see seen:see came:come knew:know known:know thought:think gave:give given:give
  found:find told:tell felt:feel left:leave brought:bring began:begin begun:begin
  kept:keep held:hold wrote:write written:write stood:stand heard:hear meant:mean
  met:meet ran:run paid:pay sat:sit spoke:speak spoken:speak led:lead grew:grow
  grown:grow lost:lose fell:fall fallen:fall sent:send built:build understood:understand
  drew:draw drawn:draw broke:break broken:break spent:spend rose:rise risen:rise
  drove:drive driven:drive bought:buy wore:wear worn:wear chose:choose chosen:choose
  threw:throw thrown:throw caught:catch won:win forgot:forget forgotten:forget ate:eat
  eaten:eat drank:drink drunk:drink sang:sing sung:sing swam:swim swum:swim flew:fly
  flown:fly slept:sleep taught:teach fought:fight sold:sell hid:hide hidden:hide
  rode:ride ridden:ride woke:wake woken:wake shook:shake shaken:shake stole:steal
  stolen:steal froze:freeze frozen:freeze bit:bite bitten:bite blew:blow blown:blow
  hung:hang fed:feed lent:lend dug:dig stuck:stick lay:lie|lay lain:lie laid:lay
  became:become mistook:mistake mistaken:mistake men:man women:woman children:child
  people:person|people feet:foot teeth:tooth mice:mouse lives:life|live wives:wife
  knives:knife leaves:leaf|leave halves:half shelves:shelf better:good|well
  best:good|well worse:bad worst:bad less:little least:little further:far farther:far
  me:i him:he us:we them:they
`;

const IRREGULAR = new Map<string, string[]>(
  IRREGULAR_TABLE.trim()
    .split(/\s+/)
    .map((pair) => {
      const [form, lemmas] = pair.split(':') as [string, string];
      return [form, lemmas.split('|')];
    }),
);

/** Окончания сокращений: `n't`, `'ll`, `'re`… → полная форма. */
const CONTRACTION_SUFFIX: Record<string, string> = {
  "n't": 'not',
  "'m": 'be',
  "'re": 'be',
  "'s": 'be',
  "'ll": 'will',
  "'ve": 'have',
  "'d": 'would',
};

const SPECIAL_CONTRACTIONS: Record<string, string[]> = {
  "can't": ['can', 'not'],
  "won't": ['will', 'not'],
  "shan't": ['shall', 'not'],
  "let's": ['let', 'we'],
};

/** Разбивает предложение на токены: слова (с апострофом внутри) и числа. */
export function tokenize(sentence: string): string[] {
  return sentence.replace(/[’‘]/g, "'").match(/[A-Za-z]+(?:['-][A-Za-z]+)*|\d+(?:[.,]\d+)*/g) ?? [];
}

/** Возможные леммы словоформы в нижнем регистре, в порядке убывания правдоподобия. */
export function lemmaCandidates(word: string): string[] {
  const w = word.toLowerCase();
  const out = new Set<string>([w]);
  for (const irr of IRREGULAR.get(w) ?? []) out.add(irr);

  const rules: [RegExp, string][] = [
    [/ies$/, 'y'],
    [/ied$/, 'y'],
    [/ier$/, 'y'],
    [/iest$/, 'y'],
    [/ves$/, 'f'],
    [/ves$/, 'fe'],
    [/(ss|sh|ch|x|z|o)es$/, '$1'],
    [/s$/, ''],
    [/([^aeiou])\1ed$/, '$1'],
    [/ed$/, 'e'],
    [/ed$/, ''],
    [/([^aeiou])\1ing$/, '$1'],
    [/ing$/, 'e'],
    [/ing$/, ''],
    [/([^aeiou])\1er$/, '$1'],
    [/([^aeiou])\1est$/, '$1'],
    [/er$/, 'e'],
    [/er$/, ''],
    [/est$/, 'e'],
    [/est$/, ''],
    [/ly$/, ''],
  ];
  for (const [pattern, replacement] of rules) {
    if (pattern.test(w)) {
      const candidate = w.replace(pattern, replacement);
      if (candidate.length >= 2) out.add(candidate);
    }
  }
  return [...out];
}

/** Раскрывает сокращения: `don't` → `do`, `not`; `I'm` → `i`, `be`. Притяжательное `'s` отбрасывается. */
export function expandToken(token: string): string[] {
  const lower = token.toLowerCase();
  const special = SPECIAL_CONTRACTIONS[lower];
  if (special) return special;
  for (const [suffix, full] of Object.entries(CONTRACTION_SUFFIX)) {
    if (lower.endsWith(suffix) && lower.length > suffix.length) {
      const base = lower.slice(0, -suffix.length);
      // 's — и «is», и притяжательный падеж: оба варианта допустимы, глагол be уровня A1.
      return suffix === "'s" ? [base] : [base, full];
    }
  }
  if (lower.includes('-')) return lower.split('-');
  return [lower];
}
