// Servizi facoltativi a prezzo (trasporto, installazione): si sommano DOPO l'eventuale sconto, quindi
// non vengono scontati. `offerte.totale` resta il totale di macchina + accessori.
// I prezzi proposti sono quelli usuali nelle offerte Biglia 2026 (trasporto come MACERA 06/2026, installazione = 1 giornata Biglia).
export const SERVIZI = [
  { campo: 'costo_trasporto', etichetta: 'Trasporto, scarico e posizionamento', proposto: 2500 },
  { campo: 'costo_installazione', etichetta: 'Installazione e corso d’istruzione', proposto: 2000 },
]

// Importo scritto a mano: accetta "2500", "2.500", "2.500,50", "€ 2.500". Vuoto o non valido = null.
export function leggiImporto(testo) {
  let t = String(testo ?? '').replace(/[€\s]/g, '')
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = Number(t)
  return n > 0 ? Math.round(n * 100) / 100 : null
}

// Righe dei servizi valorizzati, da un oggetto con i campi costo_* (offerta salvata o form già letto).
export function righeServizi(valori) {
  return SERVIZI.filter((s) => Number(valori?.[s.campo]) > 0).map((s) => ({ etichetta: s.etichetta, importo: Number(valori[s.campo]) }))
}

export const totaleServizi = (righe) => righe.reduce((somma, r) => somma + r.importo, 0)
