export const maxDuration = 300;
import { themenHolen, ideenHolen, clampZahl, kuerzen, zuViel, MAX_THEMA, MAX_STECKBRIEF } from '../../lib/claude';

export async function POST(req) {
  if (zuViel(req, 15)) return Response.json({ error: 'Für heute ist das Tageslimit erreicht. Morgen geht es weiter.' }, { status: 429 });
  try {
    const body = await req.json();
    const oberthemaEingabe = kuerzen(body.oberthema, MAX_THEMA);
    const steckbrief = kuerzen(body.steckbrief, MAX_STECKBRIEF);
    const produktEingabe = kuerzen(body.produkt, MAX_THEMA);
    const anzahlThemen = clampZahl(body.anzahlThemen, 3, 5, 4);
    const anzahlIdeen = clampZahl(body.anzahlIdeen, 5, 30, 15);

    if (!oberthemaEingabe && !steckbrief) {
      return Response.json({ error: 'Oberthema fehlt' }, { status: 400 });
    }

    const kopf = await themenHolen(oberthemaEingabe, anzahlThemen, steckbrief, produktEingabe);
    const titles = Array.isArray(kopf?.unterthemen) ? kopf.unterthemen.map((t) => String(t).trim()).filter(Boolean).slice(0, anzahlThemen) : [];
    const oberthema = oberthemaEingabe || String(kopf?.oberthema || '').trim();
    const produkt = produktEingabe || String(kopf?.produkt || '').trim();

    if (!titles.length || !oberthema) {
      return Response.json({ error: 'Unterthemen konnten nicht erstellt werden' }, { status: 502 });
    }

    const unterthemen = await Promise.all(
      titles.map(async (titel, nummer) => ({
        titel,
        ideen: await ideenHolen({ oberthema, unterthema: titel, andere: titles, anzahl: anzahlIdeen, steckbrief, produkt, nummer })
      }))
    );

    return Response.json({ oberthema, produkt, steckbrief, unterthemen });
  } catch (err) {
    return Response.json({ error: 'Da ist etwas schiefgelaufen. Versuch es bitte nochmal.', detail: String(err.message || '').slice(0, 200) }, { status: 500 });
  }
}
