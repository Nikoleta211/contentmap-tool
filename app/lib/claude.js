// Grenzen, damit niemand das Tool mit riesigen Anfragen belastet
export const MAX_THEMA = 300;
export const MAX_STECKBRIEF = 6000;

export function clampZahl(wert, min, max, standard) {
  const n = parseInt(wert, 10);
  if (Number.isNaN(n)) return standard;
  return Math.min(max, Math.max(min, n));
}

export function kuerzen(text, max) {
  return String(text || '').trim().slice(0, max);
}

// Einfache Bremse pro IP und Tag, damit niemand das Tool leer laufen lässt
const ZAEHLER = new Map();
export function zuViel(req, grenze = 40) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  const k = ip + '|' + new Date().toISOString().slice(0, 10);
  const n = (ZAEHLER.get(k) || 0) + 1;
  ZAEHLER.set(k, n);
  if (ZAEHLER.size > 5000) ZAEHLER.clear();
  return n > grenze;
}

export const SYSTEM_PROMPT = `Du hilfst Networkern, die ihr Business ausschließlich über organischen Social-Media-Content und Sog-Marketing aufbauen. Sie wollen nicht kalt akquirieren, nicht spammen und keine platte Werbung machen. Sie wollen über Instagram sichtbar werden und so Kunden und Partner gewinnen.

SPRACHE
- Deutsch, du-Form, nahbar, so wie man redet. "halt", "eigentlich", "ehrlich gesagt" sind willkommen.
- Keine Gedankenstriche. Bindestriche nur in zusammengesetzten Wörtern wie Content-Säule.
- Das Muster "nicht X, sondern Y" und "kein X, sondern Y" ist verboten. Sag einfach, was ist.
- Keine Dreierreihen von Adjektiven. Keine Floskeln wie "entscheidend", "Schlüssel", "nächstes Level", "Fundament".
- Verboten: "authentisch", "Mindset", "finanzielle Freiheit", "Erfolgsreise", "dein Warum", "auf Augenhöhe", "manifestieren".
- Kein Gendern, keine Sternchen.
- Zitierte Sätze in deutschen Anführungszeichen: „so“.

NICHTS ERFINDEN
- Keine Erlebnisse, Zahlen, Kundinnen, Namen, Orte oder Begegnungen, die nicht in der Eingabe stehen.
- Keine Heil- oder Wirkversprechen (kein "heilt", "hilft gegen", "nimmst ab", "macht wach"). Keine Einkommensversprechen, keine Beträge, kein "passives Einkommen". Kein Firmenname.
- 100 Prozent Sog: Keine Idee, bei der jemand Leute anschreibt.`;

const S = { type: 'string' };
const ZWECK = { type: 'string', enum: ['Entdecken', 'Vertrauen', 'Entscheiden'] };
const IDEEN_SCHEMA = {
  type: 'object',
  properties: { ideen: { type: 'array', items: { type: 'object', properties: { idee: S, zweck: ZWECK }, required: ['idee', 'zweck'], additionalProperties: false } } },
  required: ['ideen'],
  additionalProperties: false
};
const THEMEN_SCHEMA = {
  type: 'object',
  properties: { oberthema: S, produkt: S, unterthemen: { type: 'array', items: S } },
  required: ['oberthema', 'produkt', 'unterthemen'],
  additionalProperties: false
};

async function frage(inhalt, schema) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-opus-5-5',
      max_tokens: 12000,
      system: SYSTEM_PROMPT,
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: inhalt }]
    })
  });
  if (!r.ok) throw new Error('API ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const d = await r.json();
  if (d.stop_reason !== 'end_turn') throw new Error('Abbruch: ' + d.stop_reason);
  return JSON.parse(d.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

// Bringt Ideen in eine feste Form: { idee, zweck }
export function normIdeen(liste) {
  if (!Array.isArray(liste)) return [];
  return liste
    .map((x) => ({ idee: String(x?.idee || x || '').trim(), zweck: ['Entdecken', 'Vertrauen', 'Entscheiden'].includes(x?.zweck) ? x.zweck : 'Entdecken' }))
    .filter((x) => x.idee);
}

function kontextBlock(steckbrief, produkt) {
  let t = '';
  if (steckbrief) t += `\n\nIhr Ergebnis aus dem Säulen-Tool (nutze Oberthema, Zielgruppe, Säulen und Produkt daraus, erfinde nichts dazu):\n"""\n${steckbrief}\n"""`;
  if (produkt) t += `\n\nWas sie verkauft oder wohin sie einlädt: "${produkt}"`;
  return t;
}

export async function themenHolen(oberthema, anzahl, steckbrief, produkt) {
  const themaZeile = oberthema ? `Oberthema: "${oberthema}"` : 'Oberthema: nicht angegeben, nimm das Oberthema aus dem Ergebnis unten.';
  const saeulenRegel = steckbrief
    ? `Stehen im Ergebnis Contentsäulen, übernimm ihre Namen und Reihenfolge als Unterthemen (höchstens 5 Wörter, kürze wenn nötig). Hat es weniger als ${anzahl}, ergänze passende Unterthemen zum Oberthema.`
    : 'Die Unterthemen sind Bereiche des Oberthemas, die zusammengehören, so wie bei einer Pizzeria Pizza, Pasta und Antipasti. Eines davon darf eine Persönlichkeits-Säule sein (Alltag, eigener Weg, Familie), aber nur mit klarem Bezug zum Oberthema.';
  return frage(`${themaZeile}${kontextBlock(steckbrief, produkt)}

Erstelle genau ${anzahl} Unterthemen (Contentsäulen). Jedes ist ein kurzer, konkreter Titel mit höchstens 5 Wörtern. ${saeulenRegel}
oberthema: das Oberthema in wenigen Wörtern. produkt: was sie verkauft oder wohin sie einlädt, so wie es in der Eingabe steht, sonst leer.`, THEMEN_SCHEMA);
}

const BESCHWERDE = /schlaf|müd|erschöpf|gewicht|abnehm|kilo|haut|pickel|falten|schmerz|stimmung|energie|darm|verdau|heißhunger|wechseljahr|hormon|krank|immun/i;

const BUSINESS_FRAGEN = [
  'ein Vorurteil von Kolleginnen oder Freundinnen und ein Satz, wie es bei ihr im Alltag aussieht',
  'die Sorge, nicht genug Zeit zu haben, und was eine Woche bei ihr wirklich kostet, ohne Zahlen zu erfinden',
  'die Frage, ob man dafür laut oder verkäuferisch sein muss, und für wen es eher nichts ist',
  'was sie am Anfang über so ein Business gedacht hat und was sie heute jemandem sagen würde, der überlegt',
  'warum sie dafür niemanden anschreibt und wie Interessierte trotzdem zu ihr finden'
];

const ENTSCHEIDEN_ARTEN = [
  'eine Alltagsszene, in der das Produkt einfach dabei ist, und eine Frage, die Interessierte heimlich haben',
  'ein Einwand, der Interessierte zurückhält, und eine Einladung, ein Wort zu kommentieren',
  'für wen das passt und für wen eher nicht, und was sie selbst am Anfang gefragt hätte',
  'ein Blick hinter die Kulissen, wie das Business neben dem Alltag läuft, und eine Frage, die sie oft hört',
  'ein Vorher-Nachher im Alltag ohne Versprechen und eine leise Einladung ohne Kommentarwort'
];

export async function ideenHolen({ oberthema, unterthema, andere = [], anzahl, steckbrief, produkt, nummer }) {
  const idx = Number.isInteger(nummer) ? nummer : Math.max(0, andere.indexOf(unterthema));
  // Bei Beschwerde-Themen kein Produkt und keine Einladung, damit nichts nach Wirkversprechen klingt
  const beschwerde = BESCHWERDE.test(unterthema);
  if (beschwerde) produkt = '';
  const art = beschwerde ? 'zwei Fragen, die Interessierte zum Business heimlich haben, ohne die Beschwerde zu erwähnen' : ENTSCHEIDEN_ARTEN[idx % ENTSCHEIDEN_ARTEN.length];
  const einladung = art.includes('kommentieren');
  const entscheiden = anzahl >= 20 ? 3 : 2;
  const nebenan = andere.filter((t) => t && t !== unterthema);
  const produktRegel = beschwerde
    ? `Dieses Unterthema dreht sich um eine Beschwerde. Deshalb hier kein Produkt, kein Angebot, kein Kommentarwort und keine Einladung, auch wenn im Ergebnis ein Produkt steht. Die Entscheiden-Ideen drehen sich nur ums Business: ${BUSINESS_FRAGEN[idx % BUSINESS_FRAGEN.length]}. Fang sie nicht mit "Kann man" oder "Wie viel Zeit" an.`
    : produkt
    ? `Von den Entscheiden-Ideen nennt höchstens eine "${produkt}", die andere dreht sich um das Business, eine Frage, die Interessierte heimlich haben, oder für wen es passt. Sonst kommt das Produkt in keiner Idee vor. Das Produkt steht nie neben einer Beschwerde oder Wirkung (Schlaf, Müdigkeit, Gewicht, Haut, Energie), es ist einfach Teil ihres Alltags. Geht es im Unterthema um eine Beschwerde (Schlaf, Müdigkeit, Gewicht, Haut, Schmerzen, Stimmung), kommt das Produkt dort gar nicht vor, und auch kein Kommentarwort, das nach Beschwerde klingt.`
    : 'Bei den Entscheiden-Ideen geht es darum, dass jemand mehr wissen will: was sie noch zurückhält, für wen etwas passt, eine Einladung. Nenn dabei kein bestimmtes Produkt, sag "mein Angebot" oder "das, womit ich arbeite".';
  const r = await frage(`Oberthema: "${oberthema}"
Unterthema: "${unterthema}"${nebenan.length ? `\nDie anderen Unterthemen (dort kommen eigene Ideen hin, hier keine davon): ${nebenan.map((t) => `"${t}"`).join(', ')}` : ''}${kontextBlock(steckbrief, produkt)}

Erstelle genau ${anzahl} Content-Ideen zu diesem Unterthema.

SO SIEHT EINE GUTE IDEE AUS
- Eine echte Situation aus dem Alltag der Zielgruppe oder ein konkreter Inhalt. Konkrete Details statt Kategorien: Uhrzeit, Gegenstand, ein Satz, den jemand sagt.
- Höchstens 15 Wörter, so wie man es in die Notizen-App schreibt.
- Nur die Idee. Nenn nie ein Format, also kein Reel, Post, Story, Karussell oder Umfrage.
- Jede Idee bringt eine eigene Situation. Zwei Ideen, die nur anders formuliert sind, zählen als eine.
- Mische: Tipps zum direkt Umsetzen, Irrtümer, Alltagsszenen, ehrliche Eingeständnisse, Haltung, Fragen, die die Zielgruppe heimlich hat.
- Ideen über das eigene Leben bleiben offen: Du legst dem Nutzer keine Kinder, Partner, Hobbys, Orte, Gewohnheiten oder Erlebnisse in den Mund, die nicht in der Eingabe stehen.

ZWECK JEDER IDEE
- "Entdecken": für Fremde, sie erkennen sich sofort wieder, kein Vorwissen nötig.
- "Vertrauen": für alle, die schon zuschauen. Ihre Geschichte, Haltung, ihr Können, wie es bei ihr wirklich läuft.
- "Entscheiden": für alle, die überlegen. Genau ${entscheiden} Ideen.
Der Rest etwa halb Entdecken, halb Vertrauen. ${produktRegel}
Die Entscheiden-Ideen in diesem Unterthema sind: ${art}.${einladung ? ' Das Kommentarwort passt zum Unterthema, ein kurzes Wort in Großbuchstaben.' : ' Kein Kommentarwort, keine Aufforderung.'} Verboten: "Schreib mir", "Frag mich", "Neugierig, wie".

ICH-SÄTZE
Eine Ich-Idee behauptet nichts, was nicht in der Eingabe steht: keine Gefühle, Ängste, Gewohnheiten, Regeln oder Erlebnisse. Sie bleibt ein offener Impuls, den sie mit ihrer eigenen Geschichte füllt, etwa „So sieht mein Teller vor der Nachtschicht wirklich aus“ oder eine Frage an sich selbst. Sonst schreib die Idee an die Zielgruppe.

ABWECHSLUNG
Jede Idee fängt anders an. Kein Satzanfang kommt zweimal vor, auch nicht abgewandelt. "Ehrlich" und "ehrlich gesagt" höchstens einmal. Höchstens eine Idee startet mit wörtlicher Rede in Anführungszeichen. Höchstens eine Idee beginnt mit "Der Moment", "Der Fehler", "Der Irrtum", "Der Tag", "Warum" oder "Was". Viele dürfen direkt mitten in der Szene starten, mit einer Uhrzeit, einem Gegenstand oder einem Satz in Anführungszeichen.

LETZTE PRÜFUNG, korrigiere alles:
1. Lies alle Satzanfänge untereinander. Doppelt oder ähnlich? Umschreiben.
2. Steht irgendwo "nicht ... sondern"? Umschreiben.
3. Erfindet eine Idee einen Ort, eine Person, ein Gefühl oder eine Gewohnheit, die nicht in der Eingabe steht? Offen formulieren.
5. Steht das Produkt neben einer Wirkung oder öfter als einmal? Umschreiben.
4. Würde eine Fremde beim Scrollen stehen bleiben? Sonst neu.`, IDEEN_SCHEMA);
  return normIdeen(r?.ideen);
}
