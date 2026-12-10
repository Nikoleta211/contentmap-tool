export const maxDuration = 300;
import { ideenHolen, clampZahl, kuerzen, zuViel, MAX_THEMA, MAX_STECKBRIEF } from '../../lib/claude';

export async function POST(req) {
  if (zuViel(req)) return Response.json({ error: 'Für heute ist das Tageslimit erreicht. Morgen geht es weiter.' }, { status: 429 });
  try {
    const body = await req.json();
    const oberthema = kuerzen(body.oberthema, MAX_THEMA);
    const unterthema = kuerzen(body.unterthema, MAX_THEMA);
    const steckbrief = kuerzen(body.steckbrief, MAX_STECKBRIEF);
    const produkt = kuerzen(body.produkt, MAX_THEMA);
    const andere = Array.isArray(body.andere) ? body.andere.slice(0, 6).map((t) => kuerzen(t, 80)) : [];
    const anzahl = clampZahl(body.anzahl, 5, 30, 15);

    if (!oberthema || !unterthema) {
      return Response.json({ error: 'Oberthema oder Unterthema fehlt' }, { status: 400 });
    }

    const ideen = await ideenHolen({ oberthema, unterthema, andere, anzahl, steckbrief, produkt });
    if (!ideen.length) {
      return Response.json({ error: 'Da kamen keine Ideen zurück. Versuch es nochmal.' }, { status: 502 });
    }
    return Response.json({ ideen });
  } catch (err) {
    return Response.json({ error: 'Da ist etwas schiefgelaufen. Versuch es bitte nochmal.', detail: String(err.message || '').slice(0, 200) }, { status: 500 });
  }
}
